package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.DealService;

import uz.autodrive.model.DealFlow;
import uz.autodrive.model.DealState;
import uz.autodrive.repo.DealQueries;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.autodrive.security.Actor;
import uz.autodrive.exception.ApiException;
import uz.autodrive.model.dto.Inputs;
import uz.autodrive.service.abstractions.IdempotencyService;
import uz.autodrive.service.abstractions.FinanceGateway;
import uz.autodrive.service.abstractions.PaymentGateway;
import uz.autodrive.service.abstractions.SignatureGateway;

/** Реализует создание сделки и транзакционные действия её жизненного цикла. */
@Service
public class DealServiceImpl implements DealService {
    private static final Logger log = LoggerFactory.getLogger(DealServiceImpl.class);
    private final JdbcTemplate db;
    private final DealQueries queries;
    private final IdempotencyService idempotency;
    private final FinanceGateway financeGateway;
    private final PaymentGateway paymentGateway;
    private final SignatureGateway signatureGateway;
    private final String defaultFinanceScenario;
    /** Получает хранилище, сервисы запросов и интеграционные порты для обработки сделок. */
    public DealServiceImpl(JdbcTemplate db, DealQueries queries, IdempotencyService idempotency,
        FinanceGateway financeGateway, PaymentGateway paymentGateway, SignatureGateway signatureGateway,
        @Value("${autodrive.fake-bank-default-scenario}") String defaultFinanceScenario) {
        this.db=db; this.queries=queries; this.idempotency=idempotency;
        this.financeGateway=financeGateway; this.paymentGateway=paymentGateway; this.signatureGateway=signatureGateway;
        this.defaultFinanceScenario=defaultFinanceScenario;
    }

    /** Проверяет входные данные, назначает менеджера, создаёт клиента и сделку, записывает события и идемпотентный ответ. */
    @Transactional
    public Map<String,Object> create(Map<String,Object> body, Actor actor, String key) {
        actor.requireRole("operator","manager","admin");
        Map<String,Object> prior=idempotency.replay(actor.id(),"CREATE_DEAL",key,body);
        if (prior!=null) return prior;
        Object clientRaw=body.get("client");
        if (!(clientRaw instanceof Map<?,?> raw)) throw ApiException.validation("Требуется клиент");
        Map<String,Object> client=new LinkedHashMap<>(); raw.forEach((k,v)->client.put(String.valueOf(k),v));
        String name=Inputs.required(client,"fullName"), phone=Inputs.required(client,"phone");
        if (name.length()<2||name.length()>160||phone.length()<7||phone.length()>30) throw ApiException.validation("Некорректные данные клиента");
        String source=Inputs.required(body,"source");
        if (!List.of("Instagram","Telegram","Сайт","Телефон","Колл-центр").contains(source)) throw ApiException.validation("Недопустимый источник");
        UUID carId=Inputs.uuid(Inputs.required(body,"interestedCarId"));
        if (db.queryForObject("SELECT count(*) FROM cars WHERE id=?",Integer.class,carId)==0) throw ApiException.notFound("Автомобиль");
        UUID clientId=UUID.randomUUID(), dealId=UUID.randomUUID();
        UUID manager=actor.role().equals("manager")?actor.id():nextManager();
        if (manager==null) throw new ApiException(503,"SERVICE_UNAVAILABLE","Нет доступного менеджера");
        Instant now=Instant.now();
        db.update("INSERT INTO clients(id,full_name,phone,normalized_phone,email,passport,tax_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
            clientId,name,phone,phone.replaceAll("\\D",""),Inputs.optional(client,"email"),Inputs.optional(client,"passport"),Inputs.optional(client,"taxId"),Timestamp.from(now),Timestamp.from(now));
        db.update("INSERT INTO deals(id,client_id,manager_id,created_by_id,interested_car_id,source,pinned,created_at,updated_at) VALUES (?,?,?,?,?,?, ?,?,?)",
            dealId,clientId,manager,actor.id(),carId,source,Boolean.TRUE.equals(body.get("pinned")),Timestamp.from(now),Timestamp.from(now));
        event(dealId,"DEAL_CREATED",actor.role().equals("operator")?"Заявка принята оператором и передана менеджеру":"Заявка создана вручную","NEW",null,actor.id());
        audit(actor,"DEAL_CREATED","deal",dealId);
        Map<String,Object> result=queries.get(dealId,actor);
        idempotency.save(actor.id(),"CREATE_DEAL",key,body,201,result);
        return result;
    }

    /** Выбирает активного менеджера по оценке и текущей нагрузке. */
    private UUID nextManager() {
        List<Map<String,Object>> rows=db.queryForList("SELECT u.id,u.full_name,(SELECT count(*) FROM deals d WHERE d.manager_id=u.id AND d.closed_at IS NULL) load,(SELECT avg((r.deal_score+r.manager_score+r.process_score)/3.0) FROM ratings r JOIN deals x ON x.id=r.deal_id WHERE x.manager_id=u.id) score FROM users u JOIN roles role ON role.id=u.role_id WHERE role.code='manager' AND u.active=true");
        if (rows.isEmpty()) throw new ApiException(503,"SERVICE_UNAVAILABLE","Нет доступного менеджера");
        Double salon=db.queryForObject("SELECT coalesce(avg((deal_score+manager_score+process_score)/3.0),0) FROM ratings",Double.class);
        double fallback=salon==null?0:salon;
        long minimum=rows.stream().mapToLong(r->((Number)r.get("load")).longValue()).min().orElse(0);
        rows.sort(Comparator.<Map<String,Object>>comparingDouble(r -> -((Number)(r.get("score")==null?fallback:r.get("score"))).doubleValue())
            .thenComparingLong(r->((Number)r.get("load")).longValue()).thenComparing(r->(String)r.get("full_name")));
        return (UUID)rows.stream().filter(r->((Number)r.get("load")).longValue()<=minimum+2).findFirst().orElse(rows.get(0)).get("id");
    }

    /** Под блокировкой проверяет доступ и версию сделки, выполняет доменное действие и сохраняет результат в одной транзакции. */
    @Transactional
    public Map<String,Object> action(UUID id, String action, Map<String,Object> body, int version, String key, Actor actor) {
        actor.requireRole("manager","head","admin");
        boolean replayable=List.of("check-finance","retry-finance","sign-contract","confirm-payment","complete-handover").contains(action);
        String operation="DEAL_"+action+"_"+id;
        if (replayable) { Map<String,Object> prior=idempotency.replay(actor.id(),operation,key,body); if (prior!=null) return prior; }
        List<Map<String,Object>> found=db.queryForList("SELECT * FROM deals WHERE id=? FOR UPDATE",id);
        if (found.isEmpty()) throw ApiException.notFound("Сделка");
        Map<String,Object> row=found.get(0);
        if (!actor.canSeeDeal((UUID)row.get("manager_id"),(UUID)row.get("created_by_id"))) throw ApiException.denied();
        if (List.of("schedule-meeting","book-test-drive","schedule-handover").contains(action)
            && !actor.id().equals(row.get("manager_id"))) throw ApiException.denied();
        int current=(Integer)row.get("version");
        if (current!=version) throw new ApiException(412,"VERSION_CONFLICT","Версия сделки изменилась",Map.of("currentVersion",current));
        String outcome=null;
        if (action.equals("check-finance")||action.equals("retry-finance")) outcome=Inputs.optional(body,"scenario")==null?(action.equals("retry-finance")?"approved":defaultFinanceScenario):Inputs.optional(body,"scenario");
        if (action.equals("sign-contract")) outcome=Inputs.optional(body,"scenario")==null?"signed":Inputs.optional(body,"scenario");
        if (action.equals("confirm-payment")) outcome=Inputs.optional(body,"scenario")==null?"success":Inputs.optional(body,"scenario");
        DealState next=DealFlow.next(new DealState((String)row.get("stage"),(String)row.get("sub_stage"),(String)row.get("delivery_step")),action,outcome);
        if (List.of("schedule-meeting","book-test-drive","schedule-handover").contains(action)) appointment(id,(UUID)row.get("manager_id"),action,body);
        if (action.equals("book-test-drive")) {
            UUID car=Inputs.uuid(Inputs.required(body,"carId"));
            if (db.queryForObject("SELECT count(*) FROM cars WHERE id=? AND active=true",Integer.class,car)==0) throw ApiException.notFound("Модель автомобиля");
            UUID trim=body.get("trimId")==null?null:Inputs.uuid(String.valueOf(body.get("trimId")));
            db.update("UPDATE deals SET interested_car_id=?,trim_id=? WHERE id=?",car,trim,id);
        }
        if (action.equals("book-test-drive")||action.equals("start-processing")) db.update("UPDATE appointments SET status='COMPLETED',updated_at=now() WHERE deal_id=? AND kind='MEETING' AND status='SCHEDULED'",id);
        if (action.equals("schedule-meeting")) {
            String phone=db.queryForObject("SELECT c.phone FROM clients c JOIN deals d ON d.client_id=c.id WHERE d.id=?",String.class,id);
            db.update("INSERT INTO notification_outbox(id,channel,recipient,template,payload) VALUES (?,'sms_simulated',?,'meeting_scheduled',?::jsonb)",
                UUID.randomUUID(),phone,"{\"dealId\":\""+id+"\",\"at\":\""+Inputs.required(body,"at")+"\"}");
        }
        if (action.equals("start-processing")) startProcessing(id,body);
        if (action.equals("complete-test-drive")) {
            int completed=db.update("UPDATE appointments SET status='COMPLETED',updated_at=now() WHERE deal_id=? AND kind='TEST_DRIVE' AND status='SCHEDULED'",id);
            if (completed==0) throw ApiException.transition("Активный тест-драйв не найден");
        }
        if (action.equals("check-finance")||action.equals("retry-finance")) finance(id,row,body,key,outcome,action.equals("retry-finance"));
        if (action.equals("sign-contract")) contract(id,body,outcome);
        if (action.equals("confirm-payment")) payment(id,row,key,outcome);
        if (action.equals("confirm-payment") && !"success".equals(outcome)) {
            Map<String,Object> unchanged=queries.get(id,actor);
            idempotency.save(actor.id(),operation,key,body,"pending".equals(outcome)?202:409,unchanged);
            return unchanged;
        }
        if (action.equals("complete-handover")) rating(id,body);
        if (action.equals("complete-handover")) db.update("UPDATE appointments SET status='COMPLETED',updated_at=now() WHERE deal_id=? AND kind='HANDOVER' AND status='SCHEDULED'",id);
        if (action.equals("reject")) { String reason=Inputs.required(body,"reason"); if(reason.length()<2||reason.length()>200) throw ApiException.validation("Некорректная причина отказа"); db.update("UPDATE deals SET lost_reason=?,lost_comment=? WHERE id=?",reason,Inputs.optional(body,"comment"),id); }
        if (action.equals("reject")) { db.update("UPDATE appointments SET status='CANCELLED',updated_at=now() WHERE deal_id=? AND status='SCHEDULED'",id); db.update("UPDATE deals SET inventory_vehicle_id=NULL,debt_deadline=NULL WHERE id=?",id); }
        if (next.stage().equals("SOLD") && row.get("inventory_vehicle_id")!=null) db.update("UPDATE inventory_vehicles SET status='SOLD',updated_at=now() WHERE id=?",row.get("inventory_vehicle_id"));
        if (next.stage().equals("LOST") && row.get("inventory_vehicle_id")!=null) db.update("UPDATE inventory_vehicles SET status='AVAILABLE',updated_at=now() WHERE id=?",row.get("inventory_vehicle_id"));
        Instant now=Instant.now();
        db.update("UPDATE deals SET stage=?::\"DealStage\",sub_stage=?::\"DealSubStage\",delivery_step=?,closed_at=CASE WHEN ? IN ('SOLD','LOST') THEN ? ELSE closed_at END,sold_at=CASE WHEN ?='SOLD' THEN ? ELSE sold_at END,archived_at=CASE WHEN ? IN ('SOLD','LOST') THEN ? ELSE archived_at END,version=version+1,updated_at=? WHERE id=?",
            next.stage(),next.subStage(),next.deliveryStep(),next.stage(),Timestamp.from(now),next.stage(),Timestamp.from(now),next.stage(),Timestamp.from(now),Timestamp.from(now),id);
        event(id,eventType(action),label(action),next.stage(),next.subStage(),actor.id());
        audit(actor,eventType(action),"deal",id);
        Map<String,Object> result=queries.get(id,actor);
        if (replayable) {
            int statusCode=200;
            if (action.equals("check-finance")||action.equals("retry-finance")) {
                statusCode=switch(outcome) { case "manual_review","delayed_approved" -> 202; case "provider_error","timeout" -> 503; case "expired" -> 409; default -> 200; };
            }
            idempotency.save(actor.id(),operation,key,body,statusCode,result);
        }
        return result;
    }

    /** Формирует ответ по последней кредитной заявке и текущему состоянию сделки. */
    public Map<String,Object> latestFinance(UUID dealId, Map<String,Object> deal) {
        Map<String,Object> row=db.queryForMap("SELECT id,status::text status FROM credit_applications WHERE deal_id=? ORDER BY created_at DESC LIMIT 1",dealId);
        return Map.of("applicationId",row.get("id"),"status",row.get("status"),"deal",deal);
    }

    /** Возвращает статус и сумму последней платёжной операции сделки. */
    public Map<String,Object> latestPayment(UUID dealId) {
        Map<String,Object> row=db.queryForMap("SELECT id,status::text status,amount FROM payment_operations WHERE deal_id=? ORDER BY created_at DESC LIMIT 1",dealId);
        return Map.of("id",row.get("id"),"status",row.get("status"),"amount",((BigDecimal)row.get("amount")).toPlainString());
    }

    /** Проверяет выбранные комплектацию и цвет, резервирует складской автомобиль и фиксирует цену. */
    private void startProcessing(UUID id, Map<String,Object> body) {
        String stage=db.queryForObject("SELECT stage::text FROM deals WHERE id=?",String.class,id);
        if ("TEST_DRIVE".equals(stage)) {
            Integer completed=db.queryForObject("SELECT count(*) FROM appointments WHERE deal_id=? AND kind='TEST_DRIVE' AND status='COMPLETED'",Integer.class,id);
            if (completed==null||completed==0) throw ApiException.transition("Сначала завершите тест-драйв");
        }
        UUID trim=Inputs.uuid(Inputs.required(body,"trimId")), color=Inputs.uuid(Inputs.required(body,"colorId"));
        String price=Inputs.required(body,"price");
        if (!price.matches("[0-9]+")) throw ApiException.validation("Некорректная цена");
        UUID vehicle=body.get("inventoryVehicleId")==null?null:Inputs.uuid(String.valueOf(body.get("inventoryVehicleId")));
        if (db.queryForObject("SELECT count(*) FROM trims WHERE id=?",Integer.class,trim)==0) throw ApiException.notFound("Комплектация");
        if (db.queryForObject("SELECT count(*) FROM car_colors cc JOIN trims t ON t.car_id=cc.car_id WHERE cc.color_id=? AND t.id=?",Integer.class,color,trim)==0) throw ApiException.validation("Цвет недоступен для выбранной модели");
        if (vehicle!=null) {
            int updated=db.update("UPDATE inventory_vehicles SET status='RESERVED',updated_at=now() WHERE id=? AND status='AVAILABLE'",vehicle);
            if (updated!=1) throw new ApiException(409,"VEHICLE_ALREADY_RESERVED","Автомобиль недоступен");
        }
        db.update("UPDATE deals SET trim_id=?,color_id=?,inventory_vehicle_id=?,interested_car_id=(SELECT car_id FROM trims WHERE id=?),price=? WHERE id=?",trim,color,vehicle,trim,new BigDecimal(price),id);
    }

    /** Создаёт встречу, тест-драйв или выдачу после проверки времени и конфликтов расписания. */
    private void appointment(UUID id, UUID manager, String action, Map<String,Object> body) {
        Instant at=Inputs.instant(Inputs.required(body,"at"));
        if (at.isBefore(Instant.now())) throw ApiException.validation("Время должно быть в будущем");
        String kind=switch(action) { case "schedule-meeting"->"MEETING"; case "book-test-drive"->"TEST_DRIVE"; default->"HANDOVER"; };
        UUID vehicle=action.equals("book-test-drive") && body.get("inventoryVehicleId")!=null?Inputs.uuid(String.valueOf(body.get("inventoryVehicleId"))):null;
        db.update("UPDATE appointments SET status='CANCELLED',updated_at=now() WHERE deal_id=? AND status='SCHEDULED'",id);
        Integer conflicts=db.queryForObject("SELECT count(*) FROM appointments WHERE manager_id=? AND status='SCHEDULED' AND starts_at<? AND ends_at>?",Integer.class,manager,Timestamp.from(at.plusSeconds(3600)),Timestamp.from(at));
        if (conflicts!=null && conflicts>0) throw new ApiException(409,"APPOINTMENT_SLOT_CONFLICT","Время уже занято");
        db.update("INSERT INTO appointments(id,deal_id,manager_id,vehicle_id,kind,starts_at,ends_at,updated_at) VALUES (?,?,?,?,?::\"AppointmentKind\",?,?,now())",
            UUID.randomUUID(),id,manager,vehicle,kind,Timestamp.from(at),Timestamp.from(at.plusSeconds(3600)));
    }

    /** Проверяет параметры финансирования и сохраняет заявку вместе с решением провайдера. */
    private void finance(UUID id, Map<String,Object> row, Map<String,Object> body, String key, String outcome, boolean retry) {
        Inputs.idempotencyKey(key);
        if (retry) {
            Timestamp deadline=(Timestamp)row.get("debt_deadline");
            if (deadline==null||!deadline.toInstant().isAfter(Instant.now())) throw ApiException.transition("Повторная проверка доступна только до истечения срока задолженности");
        } else {
            Integer active=db.queryForObject("SELECT count(*) FROM credit_applications WHERE deal_id=? AND status IN ('draft','pending','manual_review')",Integer.class,id);
            if (active!=null&&active>0) throw new ApiException(409,"CREDIT_APPLICATION_ALREADY_EXISTS","Для сделки уже существует активная кредитная заявка");
        }
        String payment=Inputs.required(body,"paymentType");
        if (!List.of("cash","card","credit","installment","leasing").contains(payment)) throw ApiException.validation("Некорректный способ оплаты");
        if (body.get("termMonths") instanceof Number term && (term.intValue()<1||term.intValue()>120)) throw ApiException.validation("Некорректный срок финансирования");
        if (body.get("downPaymentPercent") instanceof Number down && (down.intValue()<0||down.intValue()>100)) throw ApiException.validation("Некорректный первоначальный взнос");
        String status=financeGateway.decisionStatus(outcome);
        UUID application=UUID.randomUUID();
        List<UUID> previous=retry?db.query("SELECT id FROM credit_applications WHERE deal_id=? ORDER BY created_at DESC LIMIT 1",(rs,n)->rs.getObject(1,UUID.class),id):List.of();
        db.update("INSERT INTO credit_applications(id,deal_id,previous_application_id,external_application_id,idempotency_key,status,scenario,payment_type,requested_amount,term_months,down_payment_percent,updated_at) VALUES (?,?,?,?,?,?::\"CreditStatus\",?,?,?,?,?,now())",
            application,id,previous.isEmpty()?null:previous.get(0),"fake-bank-"+application,key,status,outcome,payment,(BigDecimal)row.get("price"),body.get("termMonths"),body.get("downPaymentPercent"));
        db.update("INSERT INTO credit_decisions(id,application_id,status,reason_code,approved_amount,term_months,down_payment_percent,decided_at,raw) VALUES (?,?,?::\"CreditStatus\",?,?,?,?,now(),'{}'::jsonb)",
            UUID.randomUUID(),application,status,"debt".equals(outcome)?"OUTSTANDING_DEBT":null,"approved".equals(status)?row.get("price"):null,body.get("termMonths"),body.get("downPaymentPercent"));
        db.update("UPDATE deals SET payment_type=?,debt_deadline=CASE WHEN ?='debt' THEN now()+interval '60 seconds' ELSE NULL END WHERE id=?",payment,outcome,id);
    }

    /** Проверяет способ подписания и сохраняет подписанный договор. */
    private void contract(UUID id, Map<String,Object> body, String outcome) {
        String method=Inputs.required(body,"method");
        signatureGateway.verify(method,outcome);
        if (!"signed".equals(outcome)) return;
        Long sequence=db.queryForObject("SELECT nextval('autodrive_contract_seq')",Long.class);
        UUID contractId=UUID.randomUUID();
        db.update("INSERT INTO contracts(id,deal_id,number,method,signed_at,updated_at) VALUES (?,?,?,?,now(),now())",
            contractId,id,"AD-"+java.time.Year.now().getValue()+"-"+String.format("%06d",sequence),method);
        if (method.equals("fake_e_signature")) db.update("INSERT INTO signature_requests(id,contract_id,external_request_id,status,fake_signature,expires_at,updated_at) VALUES (?,?,?,'signed',?,now()+interval '1 day',now())",
            UUID.randomUUID(),contractId,"fake-sign-"+contractId,"signed:"+contractId);
    }

    /** Создаёт платёжную операцию с результатом платёжного провайдера. */
    private void payment(UUID id, Map<String,Object> row, String key, String outcome) {
        Inputs.idempotencyKey(key);
        String status=paymentGateway.paymentStatus(outcome);
        UUID op=UUID.randomUUID();
        db.update("INSERT INTO payment_operations(id,deal_id,external_payment_id,idempotency_key,status,amount,scenario,confirmed_at,updated_at) VALUES (?,?,?,?,?::\"PaymentStatus\",?,?,?,now())",
            op,id,"fake-pay-"+op,key,status,(BigDecimal)row.get("price"),outcome,"succeeded".equals(status)?Timestamp.from(Instant.now()):null);
    }

    /** Сохраняет оценки клиента при завершении выдачи. */
    @SuppressWarnings("unchecked")
    private void rating(UUID id, Map<String,Object> body) {
        if (!(body.get("rating") instanceof Map<?,?> data)) return;
        int deal=score(data,"deal"), manager=score(data,"manager"), process=score(data,"process");
        db.update("INSERT INTO ratings(id,deal_id,deal_score,manager_score,process_score,comment) VALUES (?,?,?,?,?,?) ON CONFLICT(deal_id) DO NOTHING",
            UUID.randomUUID(),id,deal,manager,process,data.get("comment"));
    }
    /** Проверяет, что оценка по критерию находится в допустимом диапазоне. */
    private int score(Map<?,?> data,String name) {
        Object value=data.get(name); if (!(value instanceof Number number) || number.intValue()<1 || number.intValue()>5) throw ApiException.validation("Оценка должна быть от 1 до 5");
        return number.intValue();
    }
    /** Записывает доменное событие в историю сделки. */
    private void event(UUID id,String type,String label,String stage,String sub,UUID actor) {
        db.update("INSERT INTO deal_events(id,deal_id,type,label,stage,sub_stage,actor_id,metadata) VALUES (?,?,?,?,?::\"DealStage\",?::\"DealSubStage\",?,'{}'::jsonb)",UUID.randomUUID(),id,type,label,stage,sub,actor);
    }
    /** Фиксирует действие пользователя в журнале аудита. */
    private void audit(Actor actor,String action,String entity,UUID id) {
        db.update("INSERT INTO audit_logs(id,actor_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?,'{}'::jsonb)",UUID.randomUUID(),actor.id(),action,entity,id.toString());
        log.info("business action={} actorId={} entity={} entityId={}", action, actor.id(), entity, id);
    }
    /** Сопоставляет HTTP-действие с кодом доменного события. */
    private String eventType(String action) { return switch(action) { case "schedule-meeting"->"MEETING_SCHEDULED"; case "book-test-drive"->"TEST_DRIVE_BOOKED"; case "complete-test-drive"->"TEST_DRIVE_COMPLETED"; case "start-processing"->"PROCESSING_STARTED"; case "check-finance","retry-finance"->"FINANCE_CHECKED"; case "sign-contract"->"CONTRACT_SIGNED"; case "confirm-payment"->"PAYMENT_CONFIRMED"; case "advance-delivery"->"DELIVERY_ADVANCED"; case "schedule-handover"->"HANDOVER_SCHEDULED"; case "complete-handover"->"DEAL_SOLD"; default->"DEAL_REJECTED"; }; }
    /** Подбирает читаемое название события для истории сделки. */
    private String label(String action) { return switch(action) { case "schedule-meeting"->"Назначена встреча"; case "book-test-drive"->"Записан на тест-драйв"; case "complete-test-drive"->"Тест-драйв проведён"; case "start-processing"->"Оформление начато"; case "check-finance","retry-finance"->"Финансирование проверено"; case "sign-contract"->"Договор подписан"; case "confirm-payment"->"Оплата подтверждена"; case "advance-delivery"->"Подготовка автомобиля"; case "schedule-handover"->"Назначена выдача"; case "complete-handover"->"Автомобиль выдан"; default->"Сделка отклонена"; }; }
}
