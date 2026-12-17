package uz.autodrive.controller;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Эндпоинты проверки доступности приложения и базы данных. */
@RestController
@RequestMapping("/api/v1")
public class SystemController {
    private final JdbcTemplate db;
    /** Получает базу для проверки готовности приложения. */
    public SystemController(JdbcTemplate db) { this.db = db; }

    /** Подтверждает, что HTTP-приложение запущено. */
    @GetMapping("/health")
    public Map<String, String> health() { return Map.of("status", "ok"); }

    /** Проверяет подключение к базе данных и возвращает готовность сервиса. */
    @GetMapping("/readiness")
    public ResponseEntity<Map<String, String>> readiness() {
        try {
            db.queryForObject("SELECT 1", Integer.class);
            return ResponseEntity.ok(Map.of("status", "ready"));
        } catch (Exception exception) {
            return ResponseEntity.status(503).body(Map.of("status", "unavailable"));
        }
    }
}
