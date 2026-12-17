package uz.autodrive.security;

import java.util.UUID;
import uz.autodrive.exception.ApiException;
import uz.autodrive.model.enums.RoleCode;

/** Создаёт компонент с необходимыми зависимостями. */
/** Данные пользователя, полученные из действующей сессии, и правила видимости сделок. */
public record Actor(UUID id, UUID sessionId, String login, String fullName, String role) {
    /** Проверяет, что роль пользователя входит в разрешённый набор; иначе возвращает ошибку доступа. */
    public void requireRole(String... roles) {
        for (String allowed : roles) if (allowed.equals(role)) return;
        throw ApiException.denied();
    }

    /** Определяет доступ к сделке с учётом ответственного менеджера и автора заявки. */
    public boolean canSeeDeal(UUID managerId, UUID createdById) {
        return switch (RoleCode.fromDatabase(role)) {
            case MANAGER -> id.equals(managerId);
            case OPERATOR -> id.equals(createdById);
            default -> true;
        };
    }
}
