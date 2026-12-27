// O iPhone ignora o "user-scalable=no" do index.html: a pinça é barrada aqui.
// Só no toque, para o zoom do navegador continuar no computador. A foto 360°
// não perde o zoom, porque o viewer calcula o dele com os próprios toques.
if ('ongesturestart' in window && navigator.maxTouchPoints > 0) {
  const block = (e: Event) => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, block, { passive: false });
}
