package uz.autodrive.model.base;

import java.util.UUID;

/** Общий контракт моделей данных с постоянным идентификатором. */
public interface BaseEntity {
    /** Возвращает идентификатор записи. */
    UUID id();
}
