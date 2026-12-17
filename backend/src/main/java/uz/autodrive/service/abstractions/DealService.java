package uz.autodrive.service.abstractions;

import java.util.Map;
import java.util.UUID;
import uz.autodrive.security.Actor;

/** Контракт команд над сделкой и чтения результата внешних операций. */
public interface DealService {
    /** Создаёт новую сделку с проверкой ключа идемпотентности. */
    Map<String, Object> create(Map<String, Object> body, Actor actor, String key);

    /** Применяет действие к сделке с проверкой её версии. */
    Map<String, Object> action(UUID id, String action, Map<String, Object> body, int version, String key, Actor actor);

    /** Возвращает состояние последней кредитной заявки. */
    Map<String, Object> latestFinance(UUID dealId, Map<String, Object> deal);

    /** Возвращает состояние последней платёжной операции. */
    Map<String, Object> latestPayment(UUID dealId);
}
