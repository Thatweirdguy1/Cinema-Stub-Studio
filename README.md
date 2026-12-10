# Cinema Stub Studio

Cinema Stub Studio is a local-first Windows app for designing, collecting, and printing souvenir cinema tickets. Keep a screening library, make a ticket with movie artwork and editable layers, then print individual or matching seat stubs.

**For private, personal, non-commercial use only.** Tickets are commemorative and cannot be used for admission. See [LICENSE](LICENSE).

## Screenshots

The examples show real films with fictional screening details. They use public-domain artwork credited below.

![Screening library with four classic-film examples](docs/screenshots/screening-library.jpg)

![Ticket Designer with the Nosferatu example and editable layers](docs/screenshots/ticket-designer.jpg)

![Four finished tickets for Nosferatu, The General, The Cabinet of Dr. Caligari, and A Trip to the Moon](docs/screenshots/example-tickets.jpg)

## Features

- Local screening library with search, drafts, saved versions, and backups.
- Sixteen editable templates and TMDB quick starts with artwork and title logos.
- Layered artwork editing, manual photo cropping, and text contrast controls.
- Editable ticket backs and one companion stub per seat.
- Print queue, preflight warnings, A4 presets, and duplex PDF export.

## Start on Windows

1. Install Python 3.11 or newer and Node.js 22.12 or newer with npm.
2. Double-click **START.bat**. The launcher creates a Python environment, installs dependencies, builds the React app, and opens [Cinema Stub Studio](http://127.0.0.1:8780/).
3. Keep the launcher window open while working. Set a different port in the optional .env file copied from .env.example.

## TMDB setup

1. Sign in to The Movie Database and request your own credential under **Settings → API**. [TMDB API setup](https://developer.themoviedb.org/docs/authentication-application)
2. In Studio, open **Settings → TMDB connection** and enter your **API key (v3)** or **API Read Access Token**. Save it locally.
3. Open a screening, choose **Find movie artwork**, and confirm the matching film before using its posters, backdrops, or logos.

The app works without TMDB when you use your own artwork. Keep your API credential in Studio, a local environment variable, or a local .env file. Keep those credentials out of commits, issues, and screenshots.

## Screenings and artwork

Open **Browse templates** in the Designer to see all 16 editable layouts. Select a thumbnail to preview it, then create a separate design or replace the current layout. Photo layouts can reuse the current design’s main artwork. The added layouts draw on general design ideas from the [Canva movie ticket gallery](https://www.canva.com/tickets/templates/movie/), [Bitgrain’s independent cinema example](https://bitgrain.app/templates/ticket/lantern-picturehouse-film-ticket), and [filmstrip-style ticket examples](https://www.veconvert.com/convert/movie-ticket-template).

A linked screening opens **Quick start** on its first design. Pick one of three editable layouts using the linked movie’s available backdrop or poster and title logo. Use the **Quick start** button to create another design for a screening. When no suitable logo is available, the draft uses an editable title.

V3 creates **data/studio.sqlite3** on first launch. A fresh installation starts with an empty library. If you have local V2 **bookings.json** or **library.json** files, place them next to the launcher before first start. Studio backs them up and imports them, keeping seat-class prefixes and unknown fields. Personal libraries and exports stay on the local machine.

A screening can store several designs. The editor saves drafts after changes, and **Designs → Save version** records a recoverable milestone. Use **Settings → Download backup** for a portable ZIP with records, designs, preferences, uploads and cached TMDB assets. Restoring a ZIP replaces matching records and preferences and writes a recovery ZIP in the data folder first. Importing a screening JSON or CSV skips matching IDs.

Enter your TMDB v3 key or v4 read-access token in Settings, then use **Find movie artwork**, inspect the result, and confirm the match. Unlinked screenings display typographic poster cards. Live search needs an internet connection. Previously downloaded assets and movie details remain available in the local cache. A credential entered in Settings lives in the local SQLite file. Backups omit credentials. Environment variables or .env can supply a credential instead.

In the artwork browser, choose an image and click **Apply**, double-click its thumbnail, or drag it onto the canvas. For the background, choose **Edit ticket background** in Properties. Use **Layers** to select covered or hidden layers. Select a text layer to edit its colour, or switch between a title logo and editable title via the Text panel.

Select a photo layer and open **Crop and position** to drag the photo inside its frame, zoom, or show the entire photo. The position sliders offer keyboard control. Use **Position and size**, **Image mask**, and **Corner radius** to change the frame itself. On a text layer, **Text contrast** offers an adjustable shadow, outline, or fading backdrop.

## Print and export

Open **Print queue** from the library or designer to pick individual saved designs, set copy counts, and arrange their order. Open **Print preflight** to check for small text, low-resolution artwork, cut-line crossings, or tickets that exceed the printable area. Select a layer warning to edit that layer, then reopen the queue to continue. With A4 selected, **Save as my A4 preset** stores your DPI, margins, bleed, and cutting guides.

Choose **Back** above the ticket to add and edit its reverse. Both sides share the same trim size. In Export, choose **Front only**, **Back only**, or **Front and back (duplex PDF)**. Duplex PDF alternates each front sheet with its aligned reverse. Use the same flip edge in the app and the printer, and print at actual size. Designs without a back use a blank reverse.

Choose **Companion stubs** in the Designer to make one queued ticket per seat. Use the screening’s seat list or edit it before adding the set. Comma-separated seats and same-row ranges such as **J5–J10** work. Each companion uses the same design and back. If the front has no visible seat field, Studio adds a small seat label. You can reorder the companions, change copy counts, and print them together from the queue.

Default trim size is 6 × 2 inches. The defaults produce 1,800 × 600 pixels at 300 DPI or 3,600 × 1,200 at 600 DPI. PDF sheets support A4 and A3, margins, optional cutting guides, and edge-extended bleed. In the print dialog select **Actual size** or **100%**. Studio barcodes are decorative marks and never carry admission information.

Select screenings in the library to batch export their saved designs. SVG includes embedded artwork. Project JSON stores editable layers and local asset references. To move an editable project and its assets together, use a workspace backup. Custom fonts are supported by the editor and embedded in exports. Font rendering can vary across SVG viewers. The editor accepts individual uploads up to 20 MB, and the renderer caps individual images at 30 megapixels.

## Architecture and checks

React, TypeScript, Vite, Lucide, Flask and SQLite. The editor uses interactive SVG and the interface uses CSS. Preview and exports share the same layered SVG renderer. Pillow writes image DPI metadata and ReportLab lays out physical pages.

- Run `npm run check` for TypeScript.
- Run `npm run build` to build the application.
- Run `npm test` after building to exercise the app with Microsoft Edge and an isolated mock TMDB server.
- Run `.v3venv\Scripts\python.exe -m unittest discover -s tests` for migration, restart, uploads, backup restore and print checks.

The local server binds to IPv4 loopback. Set `STUB_DATA_DIR` to use a different data directory. Keep your data folder, .env, bookings.json, library.json, and ticket exports private.

TMDB attribution follows the [TMDB API FAQ](https://developer.themoviedb.org/docs/faq). The Credits section uses the TMDB logo supplied by The Movie Database.

## Artwork credits

- [Nosferatu (1922) still](https://commons.wikimedia.org/wiki/File:Nosferatu.jpg)
- [The General (1926) poster](https://commons.wikimedia.org/wiki/File:The_general_movie_poster.jpg)
- [The Cabinet of Dr. Caligari (1920) poster](https://commons.wikimedia.org/wiki/File:The_Cabinet_of_Doctor_Caligari_Movie_poster.jpg)
- [A Trip to the Moon (1902) poster](https://commons.wikimedia.org/wiki/File:Trip-to-moon-1902.jpg)

The Commons file pages identify the artwork as public domain. Their artwork remains under its original terms.
