# setlyre

A brassband have several pdf scores on a google drive, for each songs and instruments. Songs are sometimes updated, removed, and new ones are created.
The music sheets are stored by song, in a song folder, with individual pdf file per instruments.
We have to generate for each instruments a single pdf file with all songs by alphabetical order, in two format : A4 and A6 (4 sheets pages in a single pdf page)

## First approach

Using the google drive fetch api.

### Authentification

Create a new client from the google cloud auth platform, and add the credentials.json to the project root.
Add your mail address to allowed test user.

On the first run, your navigator should open for you to select the test user. After that, the token will be cached.
It will eventually expired, and since we do not handle refresh tokens right now, you should delete the `token.json` file and authentificate again.

### What the drive should look like

The ID of the root score folder is hardcoded in the script.

In this folder, we expect only all the folder for individual songs, and an optional archive folder, whose id is also harcoded in he script, which we will ignore.

Within each song folder, we extract individual instrument scores from name matching within an array of possible instrument names, since there is no convention on how someone should name their scores. We only search within direct children, to avoid subfolders archive or alternative versions.

### Which pdf tool ?

We first tried pdftk as it is easily installable on arch. Unfortunatly, it can't agregate pdf into 2x2 A6.
We then tried pdfjam, which can be found under the `texlive-binextra` package on arch.
You'll also need the `texlive-latexrecommended` package.
