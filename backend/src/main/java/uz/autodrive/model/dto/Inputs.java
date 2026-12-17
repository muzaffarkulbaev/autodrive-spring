package uz.autodrive.model.dto;

import uz.autodrive.exception.ApiException;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/** Общие проверки и преобразования входных параметров API. */
public final class Inputs {
    /** Запрещает создание экземпляров класса утилит. */
    private Inputs() {}

    /** Извлекает непустую строку из обязательного поля запроса. */
    public static String required(Map<String, Object> body, String field) {
        Object value = body.get(field);
        return required(value instanceof String text ? text : null, field);
    }

    /** Проверяет обязательную строку типизированного DTO и удаляет пробелы по краям. */
    public static String required(String value, String field) {
        if (value == null || value.isBlank()) throw ApiException.validation("Поле " + field + " обязательно");
        return value.trim();
    }

    /** Извлекает необязательную строку либо возвращает null. */
    public static String optional(Map<String, Object> body, String field) {
        Object value = body.get(field);
        return value instanceof String text && !text.isBlank() ? text.trim() : null;
    }

    /** Преобразует строку в UUID или возвращает ошибку валидации. */
    public static UUID uuid(String value) {
        try { return UUID.fromString(value); }
        catch (Exception exception) { throw ApiException.validation("Неверный UUID"); }
    }

    /** Разбирает дату и время в формате ISO-8601. */
    public static Instant instant(String value) {
        try { return Instant.parse(value); }
        catch (Exception exception) { throw ApiException.validation("Неверная дата и время"); }
    }

    /** Проверяет, что число находится в диапазоне от единицы до заданного максимума. */
    public static int positive(int value, String name, int max) {
        if (value < 1 || value > max) throw ApiException.validation("Неверный параметр " + name);
        return value;
    }

    /** Извлекает положительную версию сделки из заголовка If-Match. */
    public static int ifMatch(String value) {
        if (value == null || value.isBlank()) throw ApiException.validation("Требуется If-Match");
        try {
            String cleaned = value.replace("W/", "").replace("\"", "");
            int number = Integer.parseInt(cleaned);
            return positive(number, "If-Match", Integer.MAX_VALUE);
        } catch (NumberFormatException exception) { throw ApiException.validation("Неверный If-Match"); }
    }

    /** Проверяет допустимый формат ключа идемпотентности. */
    public static String idempotencyKey(String value) {
        if (value == null || !value.matches("[A-Za-z0-9._:-]{8,100}")) throw ApiException.validation("Требуется корректный Idempotency-Key");
        return value;
    }
}
