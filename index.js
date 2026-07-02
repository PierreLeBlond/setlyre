import path from "node:path";
import process from "node:process";
import { authenticate } from "@google-cloud/local-auth";
import { open, readFile, writeFile } from "node:fs/promises";
import { createWriteStream, mkdir, openAsBlob } from "node:fs";
import fetch from "node-fetch";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import child_process from "node:child_process";
const exec = promisify(child_process.exec);

// The scope for reading file metadata.
const SCOPES = ["https://www.googleapis.com/auth/drive"];
// The path to the credentials file.
const CREDENTIALS_PATH = path.join(process.cwd(), "credentials.json");

const TOKEN_PATH = path.join(process.cwd(), "token.json");

const INPUT_FOLDER_ID = "0B-CUEJpd3EaTcVN4R1B0bDBRVG8";
const OUTPUT_FOLDER_ID = "1QbrD67Vwod36pb3de1s22EPolEw7D3uv";
const ARCHIVE_FOLDER_ID = "0B-CUEJpd3EaTblhJSUtGcjFpNEE";

const INSTRUMENT_NAME_REGEX = new Map([
  ["fl", /FL\W|Fl\W|Flute|Flûte/],
  ["cl", /CL\W|Cl\W|Clarinette/],
  ["sa", /SA\W|Sa\W|SaxA|Saxophone_Alto|Alto_Saxophone|Sax_A|Saxophone_alto/],
  [
    "st",
    /ST\W|St\W|SaxT|Saxophone_Tenor|Saxophone_Ténor|Tenor_Saxophone|Sax_T|Saxophone_tenor|Saxophone_ténor/,
  ],
  ["sb", /SaxB|Saxophone_Baryton|Baryton_Saxophone|Sax_B|Saxophone_baryton/],
  ["tp", /TP\W|Tp\W|Trumpet|Trompette/],
  ["tb", /TB\W|Tb\W|Trombone/],
  ["eu", /EU\W|Eu\W|Eupho/],
  ["ss", /Sb\W|SB\W|Sousa|Souba/],
  ["pq", /Pq\W|PQ\W|DrumSet|batterie|Batterie|percu|Percu/],
]);

const OUTPUT_PATH = path.join(process.cwd(), "output");

const downloadFile = async (outputFolder, name, id, token) => {
  const url = `https://www.googleapis.com/drive/v3/files/${id}?alt=media`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    console.log(await response.text());
    throw new Error(`HTTP ${response.status}`);
  }

  assert.equal(response.headers.get("content-type"), "application/pdf");

  const blob = await response.blob();
  const arrayBuffer = await blob.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  await createWriteStream(`${outputFolder}/${name}`).write(buffer);
};

const downloadInstrumentFiles = async (
  outputFolder,
  instrumentFiles,
  token,
) => {
  mkdir(outputFolder, { recursive: true }, (err) => {
    if (err) {
      throw err;
    }
  });
  await Promise.all(
    instrumentFiles.map((instrumentFile) =>
      downloadFile(outputFolder, instrumentFile.name, instrumentFile.id, token),
    ),
  );
};

const runCommand = async (command) => {
  const { stdout, stderr } = await exec(command);
  if (stdout) {
    console.log(stdout);
  }
  if (stderr) {
    console.error(stderr);
  }
};

const concatInstrumentFiles = async (
  inputFolderName,
  instrumentFiles,
  outputFolderName,
  instrumentName,
) => {
  const input = instrumentFiles
    .map((instrumentFile) => {
      return `"${inputFolderName}/${instrumentFile.name}"`;
    })
    .join(" ");
  const fileName = `${instrumentName}.pdf`;
  const lyreFileName = `${instrumentName}-lyre.pdf`;
  await runCommand(`pdfjam ${input} --outfile ${outputFolderName}/${fileName}`);
  await runCommand(
    `pdfjam ${input} --outfile ${outputFolderName}/${lyreFileName} --nup 2x2`,
  );

  return [fileName, lyreFileName];
};

const uploadFile = async (filePath, fileName, id, token) => {
  const blob = await openAsBlob(filePath, {
    type: "application/pdf",
  });

  const form = new FormData();

  form.append(
    "metadata",
    new Blob(
      [
        JSON.stringify({
          name: fileName,
          parents: [id],
        }),
      ],
      {
        type: "application/json",
      },
    ),
  );

  form.append("file", blob, fileName);

  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    },
  );

  const json = await response.json();
  console.log(json);
};

async function main() {
  let token;

  try {
    const filehandle = await open(TOKEN_PATH);
    const data = await readFile(filehandle);
    const dataObject = await JSON.parse(data);
    token = dataObject.token;
    await filehandle.close();
  } catch {
    const filehandle = await open(TOKEN_PATH, "w+");

    // Authenticate with Google and get an authorized client.
    const auth = await authenticate({
      scopes: SCOPES,
      keyfilePath: CREDENTIALS_PATH,
    });

    const accessToken = await auth.getAccessToken();
    token = accessToken.token;

    await writeFile(filehandle, JSON.stringify(accessToken), "utf8");
    await filehandle.close();
  }

  const query =
    "mimeType='application/vnd.google-apps.folder' and name contains 'Partitions'";
  const partsQuery = `mimeType='application/vnd.google-apps.folder' and '${INPUT_FOLDER_ID}' in parents`;

  const listUrl = "https://www.googleapis.com/drive/v3/files";
  const url = `${listUrl}?q=${partsQuery}`;

  const result = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const filesData = await result.json();

  const folders = filesData.files.filter(
    (item) => item.id != ARCHIVE_FOLDER_ID,
  );
  if (!folders || folders.length === 0) {
    console.log("No files found.");
    return;
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));

  const scores = await Promise.all(
    folders.map(async (folder) => {
      const scoreQuery = `mimeType='application/pdf' and '${folder.id}' in parents`;
      const scoreUrl = `${listUrl}?q=${scoreQuery}`;
      const scoreData = await fetch(scoreUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      return scoreData.json();
    }),
  );

  console.log(`Found ${scores.length} scores.`);

  const instruments = new Map();

  scores.forEach((score) => {
    score.files.forEach((instrumentFile) => {
      INSTRUMENT_NAME_REGEX.entries().forEach(
        ([instrumentName, instrumentRegex]) => {
          if (instrumentRegex.test(instrumentFile.name)) {
            let instrumentFiles = instruments.get(instrumentName);
            if (!instrumentFiles) {
              instrumentFiles = [];
              instruments.set(instrumentName, instrumentFiles);
            }
            instrumentFiles.push(instrumentFile);
          }
        },
      );
    });
  });

  mkdir(OUTPUT_PATH, { recursive: true }, (err) => {
    if (err) {
      throw err;
    }
  });

  await Promise.all(
    instruments.entries().map(async ([instrumentName, instrumentFiles]) => {
      const instrumentFolderName = `${OUTPUT_PATH}/${instrumentName}`;
      //console.log(`Found ${instrumentFiles.length} ${instrumentName} scores.`);
      //await downloadInstrumentFiles(instrumentFolderName, instrumentFiles, token);
      console.log(`Downloaded ${instrumentName} scores.`);

      const fileNames = await concatInstrumentFiles(
        instrumentFolderName,
        instrumentFiles,
        OUTPUT_PATH,
        instrumentName,
      );
      console.log(`Concatened ${instrumentName} scores.`);

      await Promise.all(
        fileNames.map(async (fileName) => {
          await uploadFile(
            `${OUTPUT_PATH}/${fileName}`,
            fileName,
            OUTPUT_FOLDER_ID,
            token,
          );
        }),
      );
      console.log(`Uploaded ${instrumentName} scores.`);
    }),
  );
}

await main();
