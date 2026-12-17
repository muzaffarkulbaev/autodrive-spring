import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* Готовит собранный HTML к открытию по file:// двойным кликом.
 *
 * Две правки, обе обязательные:
 *  1. Снять type="module". Браузеры блокируют модульные скрипты на file:// —
 *     origin становится null и срабатывает CORS, страница остаётся белой.
 *  2. Перенести скрипт в конец body. Модульный скрипт откладывался
 *     автоматически, классический — нет: он выполнится в <head> раньше,
 *     чем появится <div id="root">, и React упадёт с ошибкой 299.
 *
 * Работает в generateBundle, то есть после того, как singlefile уже
 * встроил скрипт и стили внутрь HTML.
 */
const prepareForFileProtocol = () => ({
  name: 'prepare-for-file-protocol',
  enforce: 'post',
  generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== 'asset' || !file.fileName.endsWith('.html')) continue;

      let html = String(file.source);
      const scripts = [];

      html = html
        .replace(/<script\s+type="module"(?:\s+crossorigin)?\s*>/g, '<script>')
        // rel и crossorigin на инлайновом <style> ничего не делают
        .replace(/<style\s+rel="stylesheet"(?:\s+crossorigin)?\s*>/g, '<style>')
        .replace(/[ \t]*<script>[\s\S]*?<\/script>\n?/g, (m) => {
          scripts.push(m.trim());
          return '';
        });

      if (scripts.length) {
        // Замена обязательно функцией, а не строкой: в строке замены
        // JS трактует $' и $& как спецпоследовательности, а минифицированный
        // бандл их содержит — файл раздувался с 380 КБ до 4,4 МБ.
        const tail = `  ${scripts.join('\n  ')}\n</body>`;
        html = html.replace('</body>', () => tail);
      }

      file.source = html;
    }
  },
});

/* Отметка сборки. Собранный файл скачивается вручную и легко перепутать
   со старым — браузер сохраняет копии под новыми именами, а прежняя
   вкладка продолжает показывать предыдущую версию. Дата и время сборки
   в окне профиля позволяют это проверить за секунду. */
const buildStamp = new Date().toLocaleString('ru-RU', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
});

export default defineConfig({
  define: {
    __BUILD__: JSON.stringify(buildStamp),
  },
  plugins: [react(), viteSingleFile(), prepareForFileProtocol()],
  build: {
    // Всё инлайнится в один HTML: шрифты, иконки, позже — фотографии
    // автомобилей. Иначе singlefile оставит woff2 и png внешними файлами
    // и сборка перестанет открываться двойным кликом.
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 100_000,
    modulePreload: false,
    target: 'es2019',
    rollupOptions: {
      output: { format: 'iife' },
    },
  },
});
