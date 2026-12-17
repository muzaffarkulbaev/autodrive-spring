package uz.autodrive.controller;

import uz.autodrive.service.abstractions.CatalogService;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.autodrive.model.dto.Inputs;
import uz.autodrive.exception.ApiException;

/** HTTP-доступ к моделям автомобилей и складским остаткам. */
@RestController
@RequestMapping("/api/v1/catalog")
public class CatalogController {
    private final CatalogService service;
    /** Получает сервис чтения каталога автомобилей. */
    public CatalogController(CatalogService service) { this.service = service; }

    /** Возвращает активные модели с комплектациями и цветами. */
    @GetMapping("/cars")
    public List<Map<String, Object>> cars() { return service.cars(); }

    /** Проверяет фильтры и возвращает автомобили на складе. */
    @GetMapping("/inventory")
    public List<Map<String, Object>> inventory(@RequestParam(required = false) String status, @RequestParam(required = false) String trimId) {
        if (status!=null&&!List.of("AVAILABLE","RESERVED","SOLD","SERVICE").contains(status)) throw ApiException.validation("Некорректный status");
        UUID id = trimId == null ? null : Inputs.uuid(trimId);
        return service.inventory(status, id);
    }
}
