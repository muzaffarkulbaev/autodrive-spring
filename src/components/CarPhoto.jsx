import { photoOf } from '../assets/carPhotos.js';

/* Снимок автомобиля — один компонент на все места: каталог, панель
   модели, панель сделки, выбор при оформлении.

   Класс обёртки `car-shot` несёт базовые правила: пропорцию файла 3:2,
   ограничение по ширине и вписывание изображения. Переданный className
   добавляется к ней же и настраивает окружение — отступы, фон, высоту.

   Ограничение ширины обязательно: снимки шириной 900px без него
   выводятся в натуральную величину и распирают и карточку, и сетку
   модального окна. */

export default function CarPhoto({ photoKey, model, className = '' }) {
  const src = photoOf(photoKey);
  if (!src) return null;

  return (
    <span className={`car-shot ${className}`}>
      <img src={src} alt={`BYD ${model}`} loading="lazy" />
    </span>
  );
}
