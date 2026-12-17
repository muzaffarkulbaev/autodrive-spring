package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.CatalogService;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Читает каталог автомобилей и складские остатки из базы данных. */
@Service
public class CatalogServiceImpl implements CatalogService {
    private final JdbcTemplate db;
    private final ObjectMapper json;

    /** Получает доступ к базе и JSON-десериализатор для спецификаций. */
    public CatalogServiceImpl(JdbcTemplate db, ObjectMapper json) { this.db = db; this.json = json; }

    /** Собирает активные модели, комплектации и доступные цвета. */
    public List<Map<String, Object>> cars() {
        List<Map<String, Object>> cars = new ArrayList<>();
        db.query("SELECT id,model,photo_key,specs FROM cars WHERE active=true ORDER BY model", rs -> {
            UUID id = rs.getObject("id", UUID.class);
            Map<String, Object> car = new LinkedHashMap<>();
            car.put("id", id);
            car.put("model", rs.getString("model"));
            car.put("photoKey", rs.getString("photo_key"));
            car.put("specs", jsonObject(rs.getString("specs")));
            car.put("trims", db.query("SELECT id,name,price,specs FROM trims WHERE car_id=? ORDER BY price", (trim, row) -> {
                Map<String, Object> value = new LinkedHashMap<>();
                value.put("id", trim.getObject("id", UUID.class));
                value.put("name", trim.getString("name"));
                value.put("price", trim.getBigDecimal("price").toPlainString());
                value.put("specs", jsonObject(trim.getString("specs")));
                return value;
            }, id));
            car.put("colors", db.query("SELECT c.id,c.name,c.hex FROM colors c JOIN car_colors cc ON cc.color_id=c.id WHERE cc.car_id=? ORDER BY c.name", (color, row) -> Map.of(
                "id", color.getObject("id", UUID.class), "name", color.getString("name"), "hex", color.getString("hex")), id));
            cars.add(car);
        });
        return cars;
    }

    /** Возвращает складские автомобили с необязательным фильтром по статусу и комплектации. */
    public List<Map<String, Object>> inventory(String status, UUID trimId) {
        StringBuilder sql = new StringBuilder("SELECT v.id,v.vin,v.trim_id,v.color_id,v.status::text AS status,d.id AS reserved_deal_id FROM inventory_vehicles v LEFT JOIN deals d ON d.inventory_vehicle_id=v.id WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (status != null) { sql.append(" AND v.status::text=?"); args.add(status); }
        if (trimId != null) { sql.append(" AND v.trim_id=?"); args.add(trimId); }
        sql.append(" ORDER BY v.vin");
        return db.query(sql.toString(), (rs, row) -> {
            Map<String, Object> value = new LinkedHashMap<>();
            value.put("id", rs.getObject("id", UUID.class));
            value.put("vin", rs.getString("vin"));
            value.put("trimId", rs.getObject("trim_id", UUID.class));
            value.put("colorId", rs.getObject("color_id", UUID.class));
            value.put("status", rs.getString("status"));
            value.put("reservedDealId", rs.getObject("reserved_deal_id", UUID.class));
            return value;
        }, args.toArray());
    }

    /** Преобразует JSON-спецификацию в объект; при ошибке чтения возвращает пустой объект. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> jsonObject(String source) {
        try { return json.readValue(source, Map.class); }
        catch (Exception exception) { return Map.of(); }
    }
}
