package uz.autodrive.repo;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import uz.autodrive.security.Actor;
import uz.autodrive.exception.ApiException;
import uz.autodrive.model.entity.Client;

/** Читает сделки и клиентов, применяет ограничения видимости и формирует API-представления. */
@Repository
public class DealQueries {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    /** Получает доступ к базе и JSON-десериализатор для формирования ответов. */
    public DealQueries(JdbcTemplate db, ObjectMapper json) { this.db=db; this.json=json; }

    /** Находит сделку по идентификатору и проверяет право пользователя на её просмотр. */
    public Map<String,Object> get(UUID id, Actor actor) {
        List<Map<String,Object>> rows=db.queryForList("SELECT * FROM deals WHERE id=?",id);
        if (rows.isEmpty()) throw ApiException.notFound("Сделка");
        Map<String,Object> row=rows.get(0);
        if (!actor.canSeeDeal((UUID)row.get("manager_id"),(UUID)row.get("created_by_id"))) throw ApiException.denied();
        return present(row);
    }

    /** Строит страницу сделок с ролевой областью видимости, фильтрами, поиском и сортировкой. */
    public Map<String,Object> page(Actor actor, int page, int size, String stage, String subStage, String managerId, Boolean archived, Boolean board, String search, String sort, String order) {
        StringBuilder where=new StringBuilder(" WHERE 1=1");
        List<Object> args=new ArrayList<>();
        if (actor.role().equals("manager")) { where.append(" AND d.manager_id=?"); args.add(actor.id()); }
        if (actor.role().equals("operator")) { where.append(" AND d.created_by_id=?"); args.add(actor.id()); }
        if (stage!=null) { where.append(" AND d.stage::text=?"); args.add(stage); }
        if (subStage!=null) { where.append(" AND d.sub_stage::text=?"); args.add(subStage); }
        if (managerId!=null) { where.append(" AND d.manager_id=?"); args.add(UUID.fromString(managerId)); }
        if (archived!=null) where.append(archived?" AND d.archived_at IS NOT NULL":" AND d.archived_at IS NULL");
        if (Boolean.TRUE.equals(board)) where.append(" AND (d.archived_at IS NULL OR (d.stage='SOLD' AND d.sold_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent')))");
        if (search!=null && !search.isBlank()) {
            String digits=search.replaceAll("\\D","");
            where.append(digits.isEmpty()?" AND c.full_name ILIKE ?":" AND (c.full_name ILIKE ? OR c.normalized_phone LIKE ?)");
            args.add("%"+search+"%"); if (!digits.isEmpty()) args.add("%"+digits+"%");
        }
        String from=" FROM deals d JOIN clients c ON c.id=d.client_id"+where;
        Long total=db.queryForObject("SELECT count(*)"+from,Long.class,args.toArray());
        String column=switch(sort==null?"createdAt":sort) { case "updatedAt"->"d.updated_at"; case "name"->"c.full_name"; case "price"->"d.price"; case "stage"->"d.stage"; default->"d.created_at"; };
        String direction="asc".equalsIgnoreCase(order)?"ASC":"DESC";
        List<Object> withPage=new ArrayList<>(args); withPage.add(size); withPage.add((page-1)*size);
        List<Map<String,Object>> rows=db.queryForList("SELECT d.*"+from+" ORDER BY "+column+" "+direction+",d.id LIMIT ? OFFSET ?",withPage.toArray());
        return Map.of("page",page,"pageSize",size,"total",total==null?0:total,"items",rows.stream().map(this::present).toList());
    }

    /** Возвращает события сделки в хронологическом порядке. */
    public List<Map<String,Object>> history(UUID dealId) {
        return db.queryForList("SELECT * FROM deal_events WHERE deal_id=? ORDER BY occurred_at,id",dealId).stream().map(row -> {
            Map<String,Object> value=new LinkedHashMap<>();
            value.put("id",row.get("id")); value.put("type",row.get("type")); value.put("label",row.get("label"));
            value.put("stage",row.get("stage")); value.put("subStage",row.get("sub_stage"));
            value.put("metadata",parse(row.get("metadata"))); value.put("occurredAt",instant(row.get("occurred_at")));
            return value;
        }).toList();
    }

    /** Преобразует запись сделки в ответ API вместе с клиентом, встречами и историей. */
    public Map<String,Object> present(Map<String,Object> row) {
        UUID id=(UUID)row.get("id"), clientId=(UUID)row.get("client_id");
        Map<String,Object> value=new LinkedHashMap<>();
        value.put("id",id); value.put("client",client(clientId)); value.put("managerId",row.get("manager_id"));
        value.put("createdById",row.get("created_by_id")); value.put("interestedCarId",row.get("interested_car_id"));
        value.put("trimId",row.get("trim_id")); value.put("colorId",row.get("color_id")); value.put("inventoryVehicleId",row.get("inventory_vehicle_id"));
        value.put("stage",row.get("stage")); value.put("subStage",row.get("sub_stage")); value.put("source",row.get("source"));
        value.put("price",row.get("price")==null?null:((BigDecimal)row.get("price")).toPlainString());
        value.put("paymentType",row.get("payment_type")); value.put("deliveryStep",row.get("delivery_step"));
        for (String key:List.of("debt_deadline","closed_at","sold_at","archived_at","created_at","updated_at")) {
            String camel=switch(key) { case "debt_deadline"->"debtDeadline"; case "closed_at"->"closedAt"; case "sold_at"->"soldAt"; case "archived_at"->"archivedAt"; case "created_at"->"createdAt"; default->"updatedAt"; };
            value.put(camel,instant(row.get(key)));
        }
        value.put("lostReason",row.get("lost_reason")); value.put("lostComment",row.get("lost_comment"));
        value.put("pinned",row.get("pinned")); value.put("version",row.get("version"));
        value.put("appointments",db.queryForList("SELECT * FROM appointments WHERE deal_id=? ORDER BY starts_at",id).stream().map(a -> Map.<String,Object>of(
            "id",a.get("id"),"kind",a.get("kind"),"status",a.get("status"),"startsAt",instant(a.get("starts_at")),"endsAt",instant(a.get("ends_at")))).toList());
        value.put("history",history(id));
        List<Map<String,Object>> contracts=db.queryForList("SELECT number,method,signed_at FROM contracts WHERE deal_id=? ORDER BY created_at DESC LIMIT 1",id);
        value.put("contract",contracts.isEmpty()?null:Map.of("number",contracts.get(0).get("number"),"method",contracts.get(0).get("method"),"signedAt",instant(contracts.get(0).get("signed_at"))));
        List<Map<String,Object>> ratings=db.queryForList("SELECT * FROM ratings WHERE deal_id=? LIMIT 1",id);
        if (!ratings.isEmpty()) { Map<String,Object> rating=ratings.get(0); Map<String,Object> mapped=new LinkedHashMap<>();
            mapped.put("id",rating.get("id")); mapped.put("deal",rating.get("deal_score")); mapped.put("manager",rating.get("manager_score"));
            mapped.put("process",rating.get("process_score")); mapped.put("comment",rating.get("comment")); mapped.put("createdAt",instant(rating.get("created_at"))); value.put("rating",mapped);
        } else value.put("rating",null);
        return value;
    }

    /** Возвращает публичную карточку клиента по идентификатору. */
    public Map<String,Object> client(UUID id) {
        List<Map<String,Object>> rows=db.queryForList("SELECT * FROM clients WHERE id=?",id);
        if (rows.isEmpty()) throw ApiException.notFound("Клиент");
        Map<String,Object> row=rows.get(0), result=new LinkedHashMap<>();
        Client client=new Client(id,(String)row.get("full_name"),(String)row.get("phone"),(String)row.get("email"),
            (String)row.get("passport"),(String)row.get("tax_id"),
            (Instant)instant(row.get("created_at")),(Instant)instant(row.get("updated_at")));
        result.put("id",client.id()); result.put("fullName",client.fullName()); result.put("phone",client.phone());
        result.put("email",client.email()); result.put("passport",client.passport()); result.put("taxId",client.taxId());
        result.put("createdAt",client.createdAt()); result.put("updatedAt",client.updatedAt());
        return result;
    }

    /** Десериализует JSON-поле базы данных в объект ответа. */
    private Object parse(Object raw) { try { return json.readValue(raw.toString(),Map.class); } catch(Exception e) { return Map.of(); } }
    /** Преобразует временную метку базы данных в Instant, сохраняя null. */
    private Object instant(Object value) { return value==null?null:((Timestamp)value).toInstant(); }
}
