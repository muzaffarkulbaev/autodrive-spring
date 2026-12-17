/* Цвет автомобиля кружком.

   Названия вроде «White» и «Серый» приходится читать и переводить
   в голове, а цвет — единственное, что тут важно. Кружок показывает
   его напрямую, название остаётся в подсказке.

   Соответствия заданы прямо здесь, а не в токенах: это цвета краски
   кузова, а не элементы интерфейса, и в светлой теме они те же. */
const PAINT = {
  'White': '#FFFFFF',
  'Белый': '#FFFFFF',
  'Серый': '#8A8D91',
  'Чёрный': '#1A1B1D',
  'Синий': '#1E4FA3',
  'Зелёный': '#2F7D53',
  'Красный': '#B32020',
  'Серебристый': '#C4C7CB',
  'Бежевый': '#D9CBB3',
};

export default function ColorDot({ color, active = false, onSelect }) {
  const paint = PAINT[color] ?? '#8A8D91';

  const Tag = onSelect ? 'button' : 'span';

  return (
    <Tag
      className={`paint${active ? ' active' : ''}`}
      onClick={onSelect ? () => onSelect(color) : undefined}
      title={color}
      aria-label={color}
      aria-pressed={onSelect ? active : undefined}
    >
      <span className="paint-dot" style={{ background: paint }} />
      <span className="paint-name">{color}</span>
    </Tag>
  );
}
