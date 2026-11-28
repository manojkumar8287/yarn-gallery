# 🧶 Gaurika's Yarn Gallery

One-page gallery for handmade yarn creations. Plain HTML/CSS/JS, no build step, runs on GitHub Pages.

Drop a picture into the `img` folder on GitHub and it shows up on the page. Nothing else to edit.

- [What the page can do](#what-the-page-can-do)
- [1. Deploy to GitHub Pages](#1-deploy-to-github-pages)
- [2. Add new pictures](#2-add-new-pictures)
- [3. Titles and order](#3-titles-and-order)
- [4. Remove or replace a picture](#4-remove-or-replace-a-picture)
- [5. Change title and subtitle](#5-change-title-and-subtitle)
- [6. Test on your Mac](#6-test-on-your-mac)
- [7. Problems and fixes](#7-problems-and-fixes)

## What the page can do

| Feature | How |
| --- | --- |
| **Grid** | Rows of pictures. Every picture keeps its own shape: wide ones get more room, tall ones less |
| **List** | One picture after the other, as polaroids with tape |
| **Swipe** | One picture in the middle, neighbours left and right. Swipe, drag, arrow keys, arrow buttons or tap a small picture below |
| **Slideshow** | ▶ button in Swipe view, next picture every 3.5 seconds |
| **Big view** | Tap any picture. Swipe or arrow keys for next/previous, Esc or tap outside to close |
| **Favourites** | Heart on every picture, ♥ button in the bar shows only favourites. Saved in the browser of that device |
| **Shuffle** | Random order until the page is reloaded |
| **Auto update** | The page asks GitHub which files are in `img` on every visit |

Files:

```
index.html
css/style.css
js/app.js
config.json     title, subtitle
img/            the pictures
```

## 1. Deploy to GitHub Pages

1. Sign in on github.com → **New repository** → name `yarn-gallery` → **Public** → Create. Do not add a README there.
2. Put the files in the repo, **at the top level** (so `index.html` is visible right on the repo page).

   With git:

   ```bash
   cd /Users/manoj.kumar/Work/Study/Experiments/yarn-gallery
   git init -b main
   git add .
   git commit -m "Yarn gallery"
   git remote add origin https://github.com/YOUR_USERNAME/yarn-gallery.git
   git push -u origin main
   ```

   Without git: on the empty repo page click **uploading an existing file**. In Finder open the `yarn-gallery` folder, select everything **inside** it (`index.html`, `config.json`, `README.md`, `css`, `js`, `img`) and drag that selection into the browser. Do not drag the `yarn-gallery` folder itself, or the site ends up one level too deep.
3. In the repo: **Settings → Pages → Build and deployment** → Source **Deploy from a branch** → Branch **main**, folder **/ (root)** → **Save**.
4. **Actions** tab: wait for the green tick on "pages build and deployment" (about a minute).
5. The gallery is live at `https://YOUR_USERNAME.github.io/yarn-gallery/`.

The repo has to stay **Public**: the page reads the list of pictures from GitHub, and that only works for public repos.

If the files did land in a sub-folder, the page still works at `https://YOUR_USERNAME.github.io/yarn-gallery/SUBFOLDER/` and finds its pictures by itself.

## 2. Add new pictures

**On github.com (computer or phone browser):**

1. Open the repo → click the `img` folder.
2. **Add file → Upload files** → choose or drag the pictures.
3. **Commit changes**.
4. Reload the gallery. The new pictures are there, usually within a minute.

**With git:**

```bash
cd /Users/manoj.kumar/Work/Study/Experiments/yarn-gallery
cp ~/Pictures/rainbow-scarf.jpg img/
git add img
git commit -m "Add rainbow scarf"
git push
```

Good to know:

- File types: `jpg`, `jpeg`, `png`, `gif`, `webp`, `avif`, `svg`.
- iPhone `HEIC` photos do not work in browsers. Export as JPG first (in Photos: File → Export → JPEG).
- Make pictures smaller before uploading: about 1600 px on the long side, under 500 KB. Phone originals (3–8 MB each) make the page slow. On a Mac: open in Preview → Tools → Adjust Size.
- Landscape, portrait and square can be mixed freely. Every view adapts to the shape.
- Up to 1000 pictures in the folder.

## 3. Titles and order

The title comes from the file name:

| File name | Title on the page |
| --- | --- |
| `rainbow-scarf.jpg` | Rainbow Scarf |
| `03-sleepy_chick.jpg` | Sleepy Chick |
| `IMG_2231.jpg`, `1.jpg` | Creation #4 (camera names give no title) |

Pictures are sorted by file name. A number in front sets the order and is not shown:
`01-first.jpg`, `02-second.jpg`, `10-tenth.jpg`.

Rename on github.com: open the picture → **⋯ → Rename** (or the pencil) → change the name → Commit.

## 4. Remove or replace a picture

- Remove: open the picture in `img` on github.com → **⋯ → Delete file** → Commit.
- Replace: delete the old one, upload the new one. With the **same file name** the old picture can stay visible for up to 10 minutes in browsers that already loaded it; a new file name avoids that.

## 5. Change title and subtitle

Edit `config.json` on github.com (pencil icon) → Commit:

```json
{
  "title": "Gaurika's Yarn Gallery",
  "subtitle": "Little things made with yarn, a hook and lots of love",
  "imgDir": "img",
  "repo": "",
  "folder": "",
  "branch": ""
}
```

| Key | Meaning |
| --- | --- |
| `title`, `subtitle` | Text at the top of the page |
| `imgDir` | Folder with the pictures |
| `repo` | Leave empty. Only for a custom domain or a `USERNAME.github.io` root site: `"USERNAME/REPO"` |
| `folder` | Leave empty. Only together with `repo`, when the site sits in a sub-folder of the repo |
| `branch` | Leave empty for the default branch |

## 6. Test on your Mac

```bash
cd /Users/manoj.kumar/Work/Study/Experiments/yarn-gallery
python3 -m http.server 8000
```

Open <http://localhost:8000>. Locally the page reads the `img` folder straight from this little server, so new files show after a reload. Double-clicking `index.html` does not work; the browser blocks reading the folder.

## 7. Problems and fixes

| Problem | Cause and fix |
| --- | --- |
| Page shows 404 | **Settings → Pages**: branch `main`, folder `/ (root)`. Repo is Public. `index.html` at top level, or add the sub-folder to the link. Wait two minutes after the first deploy |
| "The pictures are hiding right now … 404" | Repo is private, or the `img` folder is missing or empty on GitHub. A folder only exists on GitHub once it holds a file |
| "The pictures are hiding right now … 403" | GitHub allows 60 list requests per hour per internet connection. Wait a while. Devices that opened the page before keep showing the last known pictures |
| New picture not there | Check it is inside `img` and has one of the file types above. Reload after a minute |
| A picture is missing | File is broken or not a real image (for example HEIC renamed to .jpg). Convert and upload again |
| Wrong order | Order follows file names. Add numbers in front: `01-…`, `02-…` |
| Page is slow | Pictures too large. Resize to about 1600 px and upload again |
| Favourites gone on another device | Favourites are saved per browser, not shared |
| Title or text change not visible | **Actions** tab: wait for the green tick, then reload |
