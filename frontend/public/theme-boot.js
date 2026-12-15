// Aplica el tema guardado y el estado del sidebar antes del primer paint
// (misma lógica que initialTheme() y navCollapsed de App): así nada salta al cargar.
(function () {
  var root = document.documentElement;
  try {
    var t = localStorage.getItem('dvir-theme');
    if (t !== 'light' && t !== 'dark') {
      t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    root.dataset.theme = t;
  } catch (e) { /* sin storage: el efecto de App lo resuelve */ }
  try {
    // Riel solo en escritorio: en móvil (≤ 760 px) el sidebar va abierto dentro del drawer.
    var collapsed = localStorage.getItem('ft-sidebar-collapsed') === '1' && window.innerWidth > 760;
    root.dataset.sidebar = collapsed ? 'collapsed' : 'expanded';
  } catch (e) {
    root.dataset.sidebar = 'expanded';
  }
})();
