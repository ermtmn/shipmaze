import { GAME_VERSION } from './core/version';
import { loadContent } from './data/content';
import { loadSave } from './data/save/save';

/**
 * Faz 0 giriş ekranı: içerik ve kayıt sisteminin tarayıcıda çalıştığını gösterir.
 * Faz 1'de bu ekran oyun sahnesi (Canvas, eğim kalibrasyonu, makine telgrafı) ile değiştirilecek.
 */

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function render(): void {
  const app = document.getElementById('app')!;
  const content = loadContent();
  const store = safeStorage();
  const saveResult = store ? loadSave(store, () => crypto.randomUUID()) : null;

  const contentStatus = content.errors.length
    ? `<p class="err">İçerik hatası (${content.errors.length}):</p><ul>${content.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`
    : `<p class="ok">✓ ${content.ships.length} gemi, ${content.levels.length} seviye doğrulandı</p>`;

  const saveStatus = !saveResult
    ? '<p class="err">Tarayıcı yerel depolamaya izin vermiyor (gizli sekme?)</p>'
    : saveResult.recovered
      ? `<p class="err">Bozuk kayıt yedeklendi, yeni kayıt açıldı: ${escapeHtml(saveResult.error ?? '')}</p>`
      : `<p class="ok">✓ Kayıt şeması v${saveResult.save.schemaVersion} hazır</p>`;

  app.innerHTML = `
    <h1 class="title"><small>CAPTAIN'S CHALLENGE</small>ShipMaze</h1>
    <section class="panel"><h2>İçerik</h2>${contentStatus}</section>
    <section class="panel"><h2>Kayıt</h2>${saveStatus}</section>
    <section class="panel">
      <h2>Durum</h2>
      <p>Faz 0 · proje iskeleti. Oynanabilir prototip (eğimle dümen) Faz 1'de eklenecek.</p>
    </section>
    <p class="muted">v${GAME_VERSION} · Eğitim amaçlı oyundur, gerçek seyirde kullanılmaz.</p>
  `;
}

render();
