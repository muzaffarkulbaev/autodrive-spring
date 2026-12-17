package uz.autodrive.controller;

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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.autodrive.security.Actor;
import uz.autodrive.exception.ApiException;
import uz.autodrive.model.dto.Inputs;

/** HTTP-отчёты, аналитика, рейтинги и служебные журналы с ролевыми ограничениями. */
@RestController
@RequestMapping("/api/v1")
public class ReportingController {
    private final JdbcTemplate db; private final ObjectMapper json;
    /** Получает базу и JSON-десериализатор для построения отчётов. */
    public ReportingController(JdbcTemplate db,ObjectMapper json) { this.db=db; this.json=json; }

    /** Возвращает список пользователей для руководителя или администратора. */
    @GetMapping("/users")
    public List<Map<String,Object>> users(@RequestAttribute("actor") Actor actor,@RequestParam(required=false) String role) {
        actor.requireRole("head","admin");
        String sql="SELECT u.id,u.login,u.full_name,u.active,r.code::text role FROM users u JOIN roles r ON r.id=u.role_id"+(role==null?"":" WHERE r.code::text=?")+" ORDER BY u.full_name";
        return db.queryForList(sql,role==null?new Object[]{}:new Object[]{role}).stream().map(row -> Map.<String,Object>of("id",row.get("id"),"login",row.get("login"),"fullName",row.get("full_name"),"active",row.get("active"),"role",row.get("role"))).toList();
    }

    /** Считает показатели панели управления только по доступным пользователю сделкам. */
    @GetMapping("/dashboard/summary")
    public Map<String,Object> summary(@RequestAttribute("actor") Actor actor) {
        String filter=scope(actor); Object[] args=scopeArgs(actor);
        List<Map<String,Object>> rows=db.queryForList("SELECT stage::text stage,price FROM deals WHERE 1=1"+filter,args);
        long active=rows.stream().filter(r->!List.of("SOLD","LOST").contains(r.get("stage"))).count();
        long sold=rows.stream().filter(r->"SOLD".equals(r.get("stage"))).count();
        long lost=rows.stream().filter(r->"LOST".equals(r.get("stage"))).count();
        BigDecimal revenue=rows.stream().filter(r->"SOLD".equals(r.get("stage"))).map(r->(BigDecimal)r.get("price")).filter(v->v!=null).reduce(BigDecimal.ZERO,BigDecimal::add);
        Double rating=db.queryForObject("SELECT coalesce(avg((deal_score+manager_score+process_score)/3.0),0) FROM ratings r JOIN deals d ON d.id=r.deal_id WHERE 1=1"+scope(actor,"d"),Double.class,args);
        return Map.of("active",active,"sold",sold,"lost",lost,"revenue",revenue.toPlainString(),"conversion",sold+lost==0?0.0:(double)sold/(sold+lost),"rating",rating==null?0.0:rating);
    }

    /** Строит воронку, источники, причины отказов и выручку за заданный период. */
    @GetMapping("/analytics")
    public Map<String,Object> analytics(@RequestAttribute("actor") Actor actor,@RequestParam("from") String from,@RequestParam("to") String to) {
        Instant start=Inputs.instant(from),end=Inputs.instant(to); if (end.isBefore(start)) throw ApiException.validation("Период задан неверно");
        List<Object> args=new ArrayList<>(); args.add(Timestamp.from(start)); args.add(Timestamp.from(end)); java.util.Collections.addAll(args,scopeArgs(actor));
        List<Map<String,Object>> rows=db.queryForList("SELECT stage::text stage,sub_stage::text sub_stage,source FROM deals d WHERE d.created_at>=? AND d.created_at<=?"+scope(actor,"d"),args.toArray());
        List<Map<String,Object>> closed=db.queryForList("SELECT stage::text stage,lost_reason,price FROM deals d WHERE d.closed_at>=? AND d.closed_at<=?"+scope(actor,"d"),args.toArray());
        long sold=closed.stream().filter(r->"SOLD".equals(r.get("stage"))).count(),lost=closed.stream().filter(r->"LOST".equals(r.get("stage"))).count();
        BigDecimal revenue=closed.stream().filter(r->"SOLD".equals(r.get("stage"))).map(r->(BigDecimal)r.get("price")).filter(v->v!=null).reduce(BigDecimal.ZERO,BigDecimal::add);
        Map<String,Integer> funnel=new LinkedHashMap<>(),sources=new LinkedHashMap<>(),reasons=new LinkedHashMap<>();
        for (Map<String,Object> row:rows) { increment(funnel,(String)(row.get("sub_stage")==null?row.get("stage"):row.get("sub_stage"))); increment(sources,(String)row.get("source")); }
        for (Map<String,Object> row:closed) if ("LOST".equals(row.get("stage"))) increment(reasons,(String)(row.get("lost_reason")==null?"Не указано":row.get("lost_reason")));
        return Map.of("from",start,"to",end,"leads",rows.size(),"sold",sold,"lost",lost,"revenue",revenue.toPlainString(),"conversion",sold+lost==0?0.0:(double)sold/(sold+lost),"funnel",funnel,"sources",sources,"lostReasons",reasons);
    }

    /** Возвращает оценки и текущую нагрузку менеджеров в пределах разрешённой роли. */
    @GetMapping("/ratings/managers")
    public List<Map<String,Object>> ratings(@RequestAttribute("actor") Actor actor) {
        if (actor.role().equals("operator")) throw ApiException.denied();
        String filter=actor.role().equals("manager")?" AND u.id=?":"";
        Object[] args=actor.role().equals("manager")?new Object[]{actor.id()}:new Object[]{};
        return db.queryForList("SELECT u.id,u.full_name,coalesce(count(r.id),0) count,coalesce(avg(r.deal_score),0) deal_score,coalesce(avg(r.manager_score),0) manager_score,coalesce(avg(r.process_score),0) process_score,(SELECT count(*) FROM deals x WHERE x.manager_id=u.id AND x.archived_at IS NULL) active_load FROM users u JOIN roles role ON role.id=u.role_id LEFT JOIN deals d ON d.manager_id=u.id LEFT JOIN ratings r ON r.deal_id=d.id WHERE role.code='manager'"+filter+" GROUP BY u.id,u.full_name ORDER BY u.full_name",args).stream().map(r -> {
            double deal=((Number)r.get("deal_score")).doubleValue(),manager=((Number)r.get("manager_score")).doubleValue(),process=((Number)r.get("process_score")).doubleValue();
            return Map.<String,Object>of("managerId",r.get("id"),"managerName",r.get("full_name"),"count",r.get("count"),"overall",(deal+manager+process)/3,"byCriteria",Map.of("deal",deal,"manager",manager,"process",process),"activeLoad",r.get("active_load"));
        }).toList();
    }

    /** Возвращает страницу журнала аудита администратору. */
    @GetMapping("/audit")
    public Map<String,Object> audit(@RequestAttribute("actor") Actor actor,@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="20") int pageSize) {
        actor.requireRole("admin"); int p=Inputs.positive(page,"page",100000),size=Inputs.positive(pageSize,"pageSize",100);
        Long total=db.queryForObject("SELECT count(*) FROM audit_logs",Long.class);
        List<Map<String,Object>> items=db.queryForList("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?",size,(p-1)*size).stream().map(r -> {
            Map<String,Object> out=new LinkedHashMap<>(); out.put("id",r.get("id")); out.put("actorId",r.get("actor_id")); out.put("action",r.get("action")); out.put("entityType",r.get("entity_type")); out.put("entityId",r.get("entity_id")); out.put("metadata",parse(r.get("metadata"))); out.put("createdAt",instant(r.get("created_at"))); return out;
        }).toList();
        return Map.of("page",p,"pageSize",size,"total",total==null?0:total,"items",items);
    }

    /** Возвращает администратору последние записи очереди уведомлений. */
    @GetMapping("/notifications")
    public List<Map<String,Object>> notifications(@RequestAttribute("actor") Actor actor) {
        actor.requireRole("admin");
        return db.queryForList("SELECT * FROM notification_outbox ORDER BY created_at DESC LIMIT 100").stream().map(r -> {
            Map<String,Object> out=new LinkedHashMap<>(); out.put("id",r.get("id")); out.put("channel",r.get("channel")); out.put("recipient",r.get("recipient")); out.put("template",r.get("template")); out.put("payload",parse(r.get("payload"))); out.put("status",r.get("status")); out.put("createdAt",instant(r.get("created_at"))); return out;
        }).toList();
    }

    /** Формирует SQL-ограничение видимости сделок для роли пользователя. */
    private String scope(Actor actor) { return scope(actor,""); }
    /** Формирует SQL-ограничение видимости сделок для роли пользователя. */
    private String scope(Actor actor,String alias) { String p=alias.isEmpty()?"":alias+"."; return switch(actor.role()) { case "manager"->" AND "+p+"manager_id=?"; case "operator"->" AND "+p+"created_by_id=?"; default->""; }; }
    /** Возвращает значения параметров для SQL-ограничения видимости. */
    private Object[] scopeArgs(Actor actor) { return actor.role().equals("manager")||actor.role().equals("operator")?new Object[]{actor.id()}:new Object[]{}; }
    /** Увеличивает счётчик указанной категории отчёта. */
    private void increment(Map<String,Integer> map,String key) { map.merge(key,1,Integer::sum); }
    /** Преобразует JSON-поле журнала в объект ответа. */
    private Object parse(Object data) { try { return json.readValue(data.toString(),Map.class); } catch(Exception e) { return Map.of(); } }
    /** Преобразует временную метку базы данных в Instant. */
    private Object instant(Object value) { return ((Timestamp)value).toInstant(); }
}
