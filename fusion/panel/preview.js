export function bindSnapshot(button, getCard, current, dock) {
  let session, timer;
  function hide() {
    clearTimeout(timer);
    const last = session;
    session = null;
    last?.close?.();
    window.removeEventListener("blur", hide);
    window.removeEventListener("pagehide", hide);
  }
  async function show() {
    if (button.disabled || !button.isConnected) return;
    const token = (session = {});
    window.addEventListener("blur", hide);
    window.addEventListener("pagehide", hide);
    const side = button.closest("aside");
    function local(text, blob) {
      if (session !== token) return;
      const box = document.createElement("div");
      const bottom =
        side.getBoundingClientRect().bottom -
        button.getBoundingClientRect().top +
        6;
      box.style.cssText =
        "position:absolute;z-index:3;left:6px;right:6px;bottom:" +
        bottom +
        "px;max-height:calc(100% - " +
        (bottom + 10) +
        "px);background:white;overflow:auto;border-radius:12px;box-shadow:0 3px 25px #14233c40;text-align:center;line-height:3";
      const img = new Image();
      if (blob) {
        img.src = URL.createObjectURL(blob);
        img.style.cssText = "display:block;width:100%;height:auto";
        box.append(img);
      } else box.textContent = text;
      side.append(box);
      token.close = () => {
        box.remove();
        if (blob) URL.revokeObjectURL(img.src);
      };
      token.scroll = (dy) => (box.scrollTop += dy);
    }
    try {
      const [{ blob }, target] = await Promise.all([getCard(), current()]);
      if (session !== token) return;
      if (dock) {
        const reserved = window.innerWidth - side.getBoundingClientRect().left;
        if (window.innerWidth - reserved < 360) return local("", blob);
        const view = globalThis.crawlHubPreview(reserved);
        token.close = view.close;
        token.scroll = view.scroll;
        await view.show(blob);
        return;
      }
      // Chromium extension ports serialize messages as JSON.
      const reader = new FileReader();
      reader.onload = () => {
        if (session !== token) return;
        const port = chrome.tabs.connect(target.id, {
          name: "hub-snapshot-preview",
          frameId: 0,
        });
        token.close = () => port.disconnect();
        port.onDisconnect.addListener(() => {
          void chrome.runtime.lastError;
          local("", blob);
        });
        token.scroll = (dy) => port.postMessage({ dy });
        port.postMessage({ png: reader.result.split(",")[1] });
      };
      reader.onerror = () => local("", blob);
      reader.readAsDataURL(blob);
    } catch (e) {
      local(e.message || "预览失败");
    }
  }
  button.onmouseenter = () => {
    hide();
    timer = setTimeout(show, 160);
  };
  button.onmouseleave = hide;
  button.onclick = hide;
  button.onwheel = (e) => {
    if (!session?.scroll || e.ctrlKey) return;
    e.preventDefault();
    session.scroll(e.deltaY);
  };
  return hide;
}
