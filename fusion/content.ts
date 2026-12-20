import { extractProductSnapshot } from './extractor';
import { extractPinduoduoProductSnapshot } from './pinduoduo-extractor';
import { extractAmazonUkProductSnapshot } from './amazon-uk-extractor';
import { installAmazonCaptureButtons, stopAmazonCaptureButtons } from './amazon-uk-search-extractor';
import { installAmazonDetailSourcingButton, stopAmazonDetailSourcingButton } from './amazon-uk-detail-sourcing';
import { isAmazonUkSearchPageUrl, isSupportedProductPageUrl } from './shared/constants';
import type { SnapshotResponse } from './shared/types';

// Tell the service worker which tab owns this content script. This is needed
// because a side-panel message does not carry sender.tab.
void chrome.runtime.sendMessage({ type: 'CONTENT_READY' }).catch(() => undefined);

function isSupportedPage(): boolean {
  return isSupportedProductPageUrl(location.href);
}

function isPinduoduoPage(): boolean {
  return /^https:\/\/mobile\.yangkeduo\.com\/goods\.html(?:[?#]|$)/i.test(location.href);
}

function isAmazonUkPage(): boolean {
  return /^https:\/\/www\.amazon\.co\.uk\/(?:[^?#/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?#]|$)/i.test(location.href);
}

function isAmazonUkSearchPage(): boolean {
  return /^https:\/\/www\.amazon\.co\.uk\/(?:s|gp\/search|gp\/bestsellers|gp\/new-releases|gp\/goldbox)(?:[/?#]|$)/i.test(location.href);
}

function pageMode(): 'product' | 'search' | 'unsupported' {
  if (isAmazonUkPage() || /^https:\/\/detail\.1688\.com\/offer\//i.test(location.href) || isPinduoduoPage()) return 'product';
  if (isAmazonUkSearchPage()) return 'search';
  return 'unsupported';
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'REQUEST_PAGE_MODE') {
    sendResponse({ ok: true, mode: pageMode() });
    return true;
  }
  if (message?.type !== 'REQUEST_SNAPSHOT') return undefined;
  if (!isSupportedPage()) {
    const response: SnapshotResponse = { ok: false, error: 'Current page is not a supported 1688, Pinduoduo, or Amazon UK product page.' };
    sendResponse(response);
    return true;
  }

  const extract = isAmazonUkPage()
    ? extractAmazonUkProductSnapshot
    : isPinduoduoPage()
      ? extractPinduoduoProductSnapshot
      : extractProductSnapshot;
  void extract()
    .then((snapshot) => sendResponse({ ok: true, snapshot } satisfies SnapshotResponse))
    .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Page extraction failed.' } satisfies SnapshotResponse));
  return true;
});

if (isAmazonUkSearchPageUrl(location.href)) {
  installAmazonCaptureButtons();
  stopAmazonDetailSourcingButton();
} else if (isAmazonUkPage()) {
  stopAmazonCaptureButtons();
  installAmazonDetailSourcingButton();
} else {
  stopAmazonCaptureButtons();
  stopAmazonDetailSourcingButton();
}
