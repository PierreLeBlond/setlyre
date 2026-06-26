import path from 'node:path';
import process from 'node:process';
import { authenticate } from '@google-cloud/local-auth';

// The scope for reading file metadata.
const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly'
];
// The path to the credentials file.
const CREDENTIALS_PATH = path.join(process.cwd(), 'credentials.json');

/**
 * Lists the names and IDs of up to 10 files.
 */
async function listFiles() {
  // Authenticate with Google and get an authorized client.
  const auth = await authenticate({
    scopes: SCOPES,
    keyfilePath: CREDENTIALS_PATH,
  });

  const token = await auth.getAccessToken();

  const result = await fetch(
    'https://www.googleapis.com/drive/v3/files',
    {
      headers: {
        Authorization: `Bearer ${token.token}`,
      },
    }
  );

  const data = await result.json();

  console.log(data);

  const files = data.files;
  if (!files || files.length === 0) {
    console.log('No files found.');
    return;
  }
  console.log('Files:');
  // Print the name and ID of each file.
  files.forEach((file) => {
    console.log(`${file.name} (${file.id})`);
  });
}

await listFiles();
