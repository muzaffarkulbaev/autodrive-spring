package uz.autodrive.controller;

import uz.autodrive.exception.ApiException;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.autodrive.security.Actor;
import uz.autodrive.repo.DealQueries;
import uz.autodrive.model.dto.Inputs;
import uz.autodrive.service.abstractions.IdempotencyService;

/** HTTP-операции с клиентами с учётом роли пользователя и идемпотентности создания. */
@RestController
@RequestMapping("/api/v1/clients")
public class ClientController {
    private static final Logger log = LoggerFactory.getLogger(ClientController.class);
    private final JdbcTemplate db;
    private final DealQueries queries;
    private final IdempotencyService idempotency;
    /** Получает доступ к базе, чтению клиентов и учёту идемпотентных команд. */
    public ClientController(JdbcTemplate db, DealQueries queries, IdempotencyService idempotency) { this.db=db; this.queries=queries; this.idempotency=idempotency; }

    /** Возвращает доступных пользователю клиентов с поиском и пагинацией. */
    @GetMapping
    public Map<String,Object> list(@RequestAttribute("actor") Actor actor,@RequestParam(defaultValue="1") int page,
        @RequestParam(defaultValue="20") int pageSize,@RequestParam(required=false) String search) {
        if (search!=null&&search.length()>100) throw uz.autodrive.exception.ApiException.validation("Поиск слишком длинный");
        int size=Inputs.positive(pageSize,"pageSize",100), p=Inputs.positive(page,"page",100000);
        StringBuilder sql=new StringBuilder(" FROM clients c WHERE 1=1"); List<Object> args=new ArrayList<>();
        if (actor.role().equals("manager")) { sql.append(" AND EXISTS(SELECT 1 FROM deals d WHERE d.client_id=c.id AND d.manager_id=?)"); args.add(actor.id()); }
        if (actor.role().equals("operator")) { sql.append(" AND EXISTS(SELECT 1 FROM deals d WHERE d.client_id=c.id AND d.created_by_id=?)"); args.add(actor.id()); }
        if (search!=null&&!search.isBlank()) {
            String digits=search.replaceAll("\\D","");
            sql.append(digits.isEmpty()?" AND c.full_name ILIKE ?":" AND (c.full_name ILIKE ? OR c.normalized_phone LIKE ?)");
            args.add("%"+search+"%"); if (!digits.isEmpty()) args.add("%"+digits+"%");
        }
        Long total=db.queryForObject("SELECT count(*)"+sql,Long.class,args.toArray());
        List<Object> paged=new ArrayList<>(args); paged.add(size); paged.add((p-1)*size);
        List<UUID> ids=db.query("SELECT c.id"+sql+" ORDER BY c.created_at DESC LIMIT ? OFFSET ?",(rs,n)->rs.getObject(1,UUID.class),paged.toArray());
        return Map.of("page",p,"pageSize",size,"total",total==null?0:total,"items",ids.stream().map(queries::client).toList());
    }

    /** Создаёт клиента, пишет аудит и сохраняет ответ для повторного запроса с тем же ключом. */
    @PostMapping @Transactional
    public ResponseEntity<Map<String,Object>> create(@RequestBody Map<String,Object> body,@RequestAttribute("actor") Actor actor,
        @org.springframework.web.bind.annotation.RequestHeader(value="Idempotency-Key",required=false) String key) {
        actor.requireRole("operator","manager","admin");
        Map<String,Object> prior=idempotency.replay(actor.id(),"CREATE_CLIENT",key,body);
        if (prior!=null) return ResponseEntity.status(201).body(prior);
        String name=Inputs.required(body,"fullName"),phone=Inputs.required(body,"phone"); UUID id=UUID.randomUUID(); Instant now=Instant.now();
        if (name.length()<2||name.length()>160||phone.length()<7||phone.length()>30) throw uz.autodrive.exception.ApiException.validation("Некорректные данные клиента");
        db.update("INSERT INTO clients(id,full_name,phone,normalized_phone,email,passport,tax_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
            id,name,phone,phone.replaceAll("\\D",""),Inputs.optional(body,"email"),Inputs.optional(body,"passport"),Inputs.optional(body,"taxId"),Timestamp.from(now),Timestamp.from(now));
        db.update("INSERT INTO audit_logs(id,actor_id,action,entity_type,entity_id,metadata) VALUES (?,?,'CLIENT_CREATED','client',?,'{}'::jsonb)",UUID.randomUUID(),actor.id(),id.toString());
        Map<String,Object> result=queries.client(id);
        idempotency.save(actor.id(),"CREATE_CLIENT",key,body,201,result);
        log.info("business action=CLIENT_CREATED actorId={} entity=client entityId={}", actor.id(), id);
        return ResponseEntity.status(201).body(result);
    }

    /** Проверяет область видимости и возвращает карточку клиента. */
    @GetMapping("/{clientId}")
    public Map<String,Object> get(@PathVariable String clientId,@RequestAttribute("actor") Actor actor) {
        UUID id=Inputs.uuid(clientId);
        // Keep the same role scope as the list endpoint.
        if (actor.role().equals("manager")||actor.role().equals("operator")) {
            String column=actor.role().equals("manager")?"manager_id":"created_by_id";
            Integer count=db.queryForObject("SELECT count(*) FROM deals WHERE client_id=? AND "+column+"=?",Integer.class,id,actor.id());
            if (count==null||count==0) throw uz.autodrive.exception.ApiException.notFound("Клиент");
        }
        return queries.client(id);
    }
}
