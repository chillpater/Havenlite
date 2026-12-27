import './styles.css';

const appRoot = document.getElementById('app');

if (appRoot) {
  appRoot.innerHTML = `
    <main class="boot-shell">
      <section class="boot-card">
        <h1>Havenlite — Miasma Hold</h1>
        <p>Milestone 0 scaffold ready. Core tactical engine, isometric 2.5D renderer, and village hub coming next.</p>
      </section>
    </main>
  `;
}
