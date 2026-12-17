package uz.autodrive.exception;

import java.util.Map;

/** Ожидаемая ошибка API с HTTP-статусом, кодом и дополнительными деталями. */
public final class ApiException extends RuntimeException {
    private final int status;
    private final String code;
    private final Map<String, Object> details;

    /** Создаёт ошибку без дополнительных деталей. */
    public ApiException(int status, String code, String message) {
        this(status, code, message, Map.of());
    }

    /** Создаёт ошибку с HTTP-статусом, машинным кодом и дополнительными деталями. */
    public ApiException(int status, String code, String message, Map<String, Object> details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
    }

    /** Возвращает HTTP-статус ошибки. */
    public int status() { return status; }
    /** Возвращает машинный код ошибки. */
    public String code() { return code; }
    /** Возвращает дополнительные сведения для тела ответа. */
    public Map<String, Object> details() { return details; }

    /** Создаёт ошибку валидации входных данных. */
    public static ApiException validation(String message) { return new ApiException(400, "VALIDATION_ERROR", message); }
    /** Создаёт ошибку недостаточных прав. */
    public static ApiException denied() { return new ApiException(403, "ACCESS_DENIED", "Недостаточно прав"); }
    /** Создаёт ошибку отсутствующего ресурса. */
    public static ApiException notFound(String resource) { return new ApiException(404, "RESOURCE_NOT_FOUND", resource + " не найден"); }
    /** Создаёт ошибку недопустимого перехода сделки. */
    public static ApiException transition(String message) { return new ApiException(409, "DEAL_TRANSITION_NOT_ALLOWED", message); }
}
