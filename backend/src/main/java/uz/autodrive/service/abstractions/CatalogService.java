package uz.autodrive.service.abstractions;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Контракт чтения каталога моделей и складских автомобилей. */
public interface CatalogService {
    /** Возвращает активные модели с комплектациями и цветами. */
    List<Map<String, Object>> cars();

    /** Возвращает складские автомобили по необязательным фильтрам. */
    List<Map<String, Object>> inventory(String status, UUID trimId);
}
