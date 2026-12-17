package uz.autodrive.model.enums;

import java.util.Locale;
import uz.autodrive.exception.ApiException;

/** Поддерживаемые роли пользователя в системе. */
public enum RoleCode {
    OPERATOR, MANAGER, HEAD, ADMIN;

    /** Преобразует код роли из базы данных в типизированное значение. */
    public static RoleCode fromDatabase(String value) {
        if (value == null) throw ApiException.denied();
        try { return valueOf(value.toUpperCase(Locale.ROOT)); }
        catch (IllegalArgumentException exception) { throw ApiException.denied(); }
    }
}
