package uz.autodrive.exception;

import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Преобразует ошибки приложения и инфраструктуры в единый формат ответа API. */
@RestControllerAdvice
public class ApiErrors {
    private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

    /** Собирает тело ошибки со статусом, кодом и идентификатором запроса. */
    private ResponseEntity<Map<String, Object>> response(HttpServletRequest request, int status, String code, String message, Map<String, Object> details) {
        Object requestId = request.getAttribute("requestId");
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("code", code);
        error.put("message", message);
        error.put("details", details);
        error.put("requestId", requestId == null ? UUID.randomUUID().toString() : requestId);
        return ResponseEntity.status(status).body(Map.of("error", error));
    }

    /** Возвращает HTTP-ответ для ожидаемой бизнес-ошибки. */
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> api(ApiException exception, HttpServletRequest request) {
        return response(request, exception.status(), exception.code(), exception.getMessage(), exception.details());
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class,
        MissingRequestHeaderException.class, MissingServletRequestParameterException.class, IllegalArgumentException.class})
    /** Возвращает ошибку валидации для некорректного HTTP-запроса. */
    public ResponseEntity<Map<String, Object>> validation(Exception exception, HttpServletRequest request) {
        return response(request, 400, "VALIDATION_ERROR", "Запрос содержит ошибки", Map.of());
    }

    /** Преобразует нарушение ограничения базы данных в конфликт API. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> constraint(DataIntegrityViolationException exception, HttpServletRequest request) {
        log.warn("Database constraint rejected API operation: {}", exception.getMostSpecificCause().getMessage());
        if (exception.getMostSpecificCause().getMessage().contains("appointments_") || exception.getMostSpecificCause().getMessage().contains("23P01")) {
            return response(request, 409, "APPOINTMENT_SLOT_CONFLICT", "У менеджера или автомобиля уже есть запись на это время", Map.of());
        }
        return response(request, 409, "CONFLICT", "Операция конфликтует с текущими данными", Map.of());
    }

    /** Логирует непредвиденную ошибку и возвращает общий ответ сервиса. */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> unexpected(Exception exception, HttpServletRequest request) {
        log.error("Unhandled API error", exception);
        return response(request, HttpStatus.INTERNAL_SERVER_ERROR.value(), "SERVICE_UNAVAILABLE", "Внутренняя ошибка сервиса", Map.of());
    }
}
