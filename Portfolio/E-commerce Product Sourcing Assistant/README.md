# E-commerce Product Sourcing Assistant

**CrawlHub** is a local Chrome extension that helps turn visible product-page information into structured data for listing preparation.

## The problem

Cross-border sellers often repeat the same work: inspect a source page, identify product fields, copy images and titles, and prepare a consistent export. CrawlHub brings page inspection, field selection, and local data extraction into one browser workflow. It reads information available on the page the user has opened. It does not bypass logins, rate limits, access controls, or anti-bot measures.

## Implemented capabilities

- Inspect the current page and download a structured `analysis.json` report.
- Identify visible interactive elements automatically and select page elements manually.
- Extract rows from a standard product table, including titles, image URLs, and prices.
- Prepare local CSV, JSON, and XLSX data from extracted records.
- Keep project data in the browser; the extension does not require a hosted service.

## Typical use

Open a product catalog that you are authorized to view, inspect its fields, select any important elements, extract the visible rows, and use the resulting data to prepare marketplace listings or internal review sheets.

## Verified portfolio demo

The included demo uses three fictional English product listings. In a live Ego Lite browser session, CrawlHub extracted all three titles, image URLs, and prices; identified three visible controls as one group; captured one manually selected title; and downloaded an `analysis.json` report. Its CSV and XLSX generation functions also produced output for those three records. The screenshots and 30-second video show real browser states. A small presentation-only script translates the extension's visible Chinese labels into English for this recording; the underlying extension logic is unchanged.

Screenshots: [`screenshots/`](screenshots/) · Video: [`demo/crawlhub-demo.mp4`](demo/crawlhub-demo.mp4) · Fictional test page: [`demo/sample-products.html`](demo/sample-products.html)

## Technology

JavaScript, HTML, CSS, Chrome Extension Manifest V3, browser DOM APIs, Chrome storage, IndexedDB, and client-side CSV/JSON/XLSX generation.

## Status and access

Functional prototype. The 1688 image-search and TikTok-specific workflows are still awaiting full live-site verification and are not demonstrated here. There is no public live-play link; this browser extension needs local installation. This portfolio package excludes the extension source code.
