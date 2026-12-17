package uz.autodrive.service.abstractions;

import java.util.Map;
import java.util.UUID;

/** Контракт повторного использования ответа команды с ключом идемпотентности. */
public interface IdempotencyService {
    /** Возвращает прежний ответ или null, если команда ещё не выполнялась. */
    Map<String, Object> replay(UUID actor, String operation, String key, Map<String, Object> body);

    /** Сохраняет результат команды для повторных запросов. */
    void save(UUID actor, String operation, String key, Map<String, Object> body, int status, Map<String, Object> result);
}
