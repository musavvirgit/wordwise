(() => {
  let host, root, icon, frame, selected = "", timer, dragging = false, anchorRect;
  const editable = target => target instanceof Element && !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  function dismiss() { clearTimeout(timer); host?.remove(); host = root = icon = frame = null; }
  function mount(rect) {
    dismiss();
    anchorRect=rect;
    host = document.createElement("div");
    host.style.cssText = "all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;";
    root = host.attachShadow({mode: "closed"});
    const style = document.createElement("style");
    style.textContent = 'button{font:700 15px system-ui;background:#285b4c;color:white;border:1px solid #fff;border-radius:12px;padding:8px 12px;box-shadow:0 4px 20px #0003;cursor:pointer}button:focus-visible{outline:3px solid #e4a94b}iframe{display:block;border:1px solid #d7ddd8;border-radius:18px;background:#f9faf6;box-shadow:0 12px 50px #0003;max-width:calc(100vw - 20px);max-height:calc(100vh - 20px)}';
    root.append(style);
    document.documentElement.append(host);
    position(rect, 72, 42);
    icon = document.createElement("button"); icon.textContent = "Aa ↗"; icon.title = 'Look up “' + selected + '”'; icon.setAttribute("aria-label", icon.title);
    icon.onpointerdown = event => event.preventDefault();
    icon.onclick = () => {
      try {
        if (!chrome?.runtime?.id) throw new Error("Wordwise was reloaded. Refresh this webpage to reconnect it.");
        icon.remove();
        frame = document.createElement("iframe"); frame.title = "Wordwise dictionary";
        frame.src = chrome.runtime.getURL("popup.html") + "#" + encodeURIComponent(selected);
        frame.width = "390"; frame.height = "700"; root.append(frame);
        position(rect, 392, 702); frame.focus();
      } catch (error) {
        dismiss();
        console.warn("Wordwise: the extension context expired. Refresh this webpage and try again.", error);
      }
    };
    root.append(icon);
  }
  function position(rect, width, height) {
    const left = Math.max(10, Math.min(rect.left, innerWidth - width - 10));
    const top = rect.bottom + height + 10 <= innerHeight ? rect.bottom + 8 : Math.max(10, rect.top - height - 8);
    host.style.setProperty("left", left + "px", "important"); host.style.setProperty("top", top + "px", "important");
  }
  function selection() {
    if (dragging || frame) return;
    const sel = window.getSelection();
    if (!sel?.rangeCount || editable(sel.anchorNode?.parentElement) || editable(sel.focusNode?.parentElement) || editable(document.activeElement)) { dismiss(); return; }
    let word;
    try { word = globalThis.WordwiseText.cleanWord(sel.toString()); }
    catch { dismiss(); return; }
    const range = sel.getRangeAt(0);
    const rects = [...range.getClientRects()].filter(r => r.width && r.height);
    const rect = rects.find(r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth);
    if (!rect) { dismiss(); return; }
    if (host && selected === word) { position(rect, 72, 42); return; }
    selected = word; mount(rect);
  }
  function schedule(event) {
    if (event?.composedPath().includes(host) || editable(event?.target)) return;
    clearTimeout(timer); timer = setTimeout(selection, 100);
  }
  document.addEventListener("selectionchange", schedule);
  document.addEventListener("mouseup", e => {dragging = false; schedule(e);}, true);
  document.addEventListener("pointerup", e => {dragging = false; schedule(e);}, true);
  document.addEventListener("pointercancel", () => {dragging = false;});
  document.addEventListener("keyup", schedule, true);
  document.addEventListener("pointerdown", e => {
    if (e.composedPath().includes(host)) return;
    dragging = true; dismiss();
  }, true);
  window.addEventListener("blur", () => {dragging = false;});
  document.addEventListener("keydown", e => { if (e.key === "Escape") dismiss(); });
  window.addEventListener("resize", dismiss);
  window.addEventListener("message", e => {
    if (!frame || e.source !== frame.contentWindow) return;
    if (e.data?.type === "WORDWISE_CLOSE") { dismiss(); return; }
    if (e.data?.type === "WORDWISE_RESIZE") {
      const wide = e.data.wide === true;
      frame.width = wide ? "780" : "390";
      frame.height = wide ? "775" : "700";
      frame.style.width = wide ? "780px" : "390px";
      position(anchorRect, wide ? 782 : 392, wide ? 777 : 702);
    }
  });
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m?.type === "GET_SELECTION") reply({word: editable(document.activeElement) ? "" : window.getSelection()?.toString().trim() || ""});
  });
})();
