# Facebook feed: setup

## What you get
- **Latest from Facebook** section on the site (nav link "Updates"), laid out like your sample: page header + Follow button, masonry cards, 1/2/3/4+ photo grids, video player, reaction/comment/share counts. It uses your existing dark/orange variables and Poppins font.
- **GitHub Action** (`.github/workflows/facebook-feed.yml`) that checks your Facebook Page every 15 minutes, saves new posts and photos into the repo, and commits only when something changed.
- `FB_ID` and `FB_TOKEN` live **only** in GitHub Secrets. They are never in the website files; the browser only ever reads `data/facebook.json`.

## Files to copy into your repo (same folder structure)
```
index.html                      <- replaces yours (adds link, nav item, section, script)
css/facebook-feed.css
js/facebook-feed.js
data/facebook.json              <- starter file, the Action overwrites it
img/fb/.gitkeep                 <- photos/videos get saved here
scripts/fetch-facebook.mjs
.github/workflows/facebook-feed.yml
```
`css/styles.css` is unchanged.

## 1. Get FB_ID and FB_TOKEN
1. https://developers.facebook.com/apps → **Create app** (type: Business). Note the **App ID** and **App Secret**.
2. Open the **Graph API Explorer**, pick your app, choose **User Token**, add permissions `pages_show_list` and `pages_read_engagement`, click **Generate Access Token** (log in as someone who manages the CruzConnect page).
3. Make it long-lived (open in a browser):
   `https://graph.facebook.com/v23.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=SHORT_TOKEN`
4. With the long-lived token, open `https://graph.facebook.com/v23.0/me/accounts?access_token=LONG_TOKEN`.
   Find your page in the list: its **`id` is FB_ID** and its **`access_token` is FB_TOKEN**. Page tokens made this way don't expire.
5. Optional check: paste the Page token into the Access Token Debugger. "Expires" should say *Never*.

Keep the app in **Development** mode. That's fine for reading your own page as its admin.

## 2. Add them to GitHub
Repo → **Settings → Secrets and variables → Actions → New repository secret**
- Name `FB_ID`, value = the page id
- Name `FB_TOKEN`, value = the page access token

## 3. First run
Repo → **Actions → Update Facebook feed → Run workflow**. After about a minute `data/facebook.json` and `img/fb/` fill up and the site shows your posts. After that it runs by itself every 15 minutes.

If the run fails, the log says why. Error code 190 means the token is wrong or expired.

## Good to know
- **"Automatic" = within ~15 minutes.** Facebook can't push directly into GitHub. GitHub also may delay scheduled runs a few minutes. For near-instant updates you'd add a Facebook webhook → small Cloudflare Worker → GitHub `repository_dispatch` (the workflow already listens for `facebook-post`). Ask if you want that built.
- Photos/videos are **copied into the repo** because Facebook's image links expire within days. Videos over 25 MB aren't copied; they show as a thumbnail with a play button linking to Facebook. Change with `FB_MAX_VIDEO_MB`.
- Shows the latest **9** posts (`FB_MAX_POSTS`). Older media is deleted from `img/fb/` automatically.
- Deleting a post on Facebook removes it from the site on the next run.
- Public repos: GitHub pauses scheduled workflows after 60 days without repo activity. If your page is quiet that long, just re-enable it in the Actions tab.
- Hosting on GitHub Pages: the workflow nudges a Pages rebuild after each update. Cloudflare Pages/Netlify redeploy on the commit by themselves.
- Facebook retires old Graph API versions after about 2 years. If calls ever fail with a version error, set `FB_API_VERSION` (e.g. `v24.0`) in the workflow's `env`.
