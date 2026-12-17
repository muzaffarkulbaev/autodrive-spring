import chazor from './cars/chazor.png';
import dolphin from './cars/dolphin.png';
import e2 from './cars/e2.png';
import han from './cars/han.png';
import seagull from './cars/seagull.png';
import seal6 from './cars/seal-6.png';
import songPlus from './cars/song-plus.png';
import songPro from './cars/song-pro.png';
import tang from './cars/tang.png';
import yuanPlus from './cars/yuan-plus.png';
import yuanUp from './cars/yuan-up.png';

/* Фотографии моделей.

   В каталоге хранится только photoKey — сами изображения подключаются
   здесь. Так модель данных не тащит бинарники, а сборщик сам решает,
   как их упаковать.

   Снимки уменьшены до 900px и переведены в палитру: исходные 1200px
   весили вдвое больше, а в интерфейсе фото нигде не показывается крупнее
   560px. Для сборки в один файл это полмегабайта разницы.

   Фон прозрачный, поэтому под кузов подкладывается CSS-тень — иначе
   автомобиль висит в воздухе. */

const PHOTOS = {
  Chazor: chazor,
  Dolphin: dolphin,
  E2: e2,
  Han: han,
  Seagull: seagull,
  'Seal 6': seal6,
  'Song Plus': songPlus,
  'Song Pro': songPro,
  Tang: tang,
  'Yuan Plus': yuanPlus,
  'Yuan Up': yuanUp,
};

export const photoOf = (photoKey) => PHOTOS[photoKey] ?? null;

export default PHOTOS;
