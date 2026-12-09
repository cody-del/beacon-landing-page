(() => {
  // Shared by both landing pages. Load the map library only when the map is close to the
  // viewport. Absolute paths, because the exterior page lives at /exterior-shades/.
  const map = document.querySelector('#coverage-map');
  const loadScript = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src; script.onload = resolve; script.onerror = reject;
    document.head.append(script);
  });
  const loadMap = async () => {
    try {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = '/vendor/leaflet/leaflet.css';
      const styled = new Promise((resolve, reject) => { css.onload = resolve; css.onerror = reject; });
      document.head.append(css);
      await Promise.all([styled, loadScript('/vendor/leaflet/leaflet.js')]);
      await loadScript('/service-area.js');
    } catch {
      map.hidden = true;
      document.querySelector('#map-fallback').hidden = false;
    }
  };
  if (map && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); loadMap(); }
    }, {rootMargin: '600px'});
    observer.observe(map);
  } else if (map) loadMap();

  // Phone contact bar (Call / quote): hidden while the quote form is on screen, while a field
  // has focus (the keyboard is open) and while a review dialog is open.
  const bar = document.querySelector('.mobile-contact');
  const form = document.querySelector('#consultation');
  if (!bar || !form || !('IntersectionObserver' in window)) return;
  let formVisible = true;
  const updateBar = () => {
    bar.hidden = formVisible || !!document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  };
  new IntersectionObserver(entries => {
    for (const entry of entries) formVisible = entry.isIntersecting;
    updateBar();
  }).observe(form);
  document.addEventListener('focusin', updateBar);
  document.addEventListener('focusout', () => setTimeout(updateBar, 0));
  const dialog = document.querySelector('#review-dialog');
  if (dialog) new MutationObserver(updateBar).observe(dialog, {attributes: true, attributeFilter: ['open']});
})();
