package uz.autodrive.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import uz.autodrive.security.Actor;
import uz.autodrive.service.abstractions.DealService;
import uz.autodrive.repo.DealQueries;
import uz.autodrive.exception.ApiException;
import uz.autodrive.model.dto.Inputs;

/** Демонстрационные вебхуки банка и платежей, а также сценарий имитации звонка. */
@RestController
@RequestMapping("/api/v1/dev/integrations")
public class DevController {
    private static final Logger log = LoggerFactory.getLogger(DevController.class);
    private final JdbcTemplate db; private final DealService deals; private final DealQueries queries; private final ObjectMapper json; private final String secret;
    /** Получает зависимости демонстрационных вебхуков и секрет проверки подписи. */
    public DevController(JdbcTemplate db,DealService deals,DealQueries queries,ObjectMapper json,@Value("${autodrive.fake-webhook-secret:CHANGE_ME_123}") String secret) {
        this.db=db; this.deals=deals; this.queries=queries; this.json=json; this.secret=secret;
    }

    /** Проверяет подпись и дедупликацию банковского события, затем обновляет кредитную заявку. */
    @PostMapping("/banking/webhooks") @Transactional
    public Map<String,Boolean> bank(@RequestBody Map<String,Object> body,@RequestHeader(value="X-Fake-Signature",required=false) String signature) {
        verify(body,signature); String eventId=Inputs.required(body,"eventId"), external=Inputs.required(body,"externalApplicationId"), status=Inputs.required(body,"status");
        if (duplicate("fake-bank",eventId)) return Map.of("processed",false,"duplicate",true);
        List<Map<String,Object>> apps=db.queryForList("SELECT * FROM credit_applications WHERE external_application_id=?",external);
        if (apps.isEmpty()) throw ApiException.notFound("Кредитная заявка");
        Map<String,Object> app=apps.get(0); UUID deal=(UUID)app.get("deal_id");
        db.update("UPDATE credit_applications SET status=?::\"CreditStatus\",updated_at=now() WHERE id=?",status,app.get("id"));
        if (status.equals("approved")) {
            int changed=db.update("UPDATE deals SET sub_stage='CONTRACT',debt_deadline=NULL,version=version+1,updated_at=now() WHERE id=? AND stage='PROCESS' AND sub_stage='FINANCE'",deal);
            if (changed>0) db.update("INSERT INTO deal_events(id,deal_id,type,label,stage,sub_stage,metadata) VALUES (?,?,'FINANCE_APPROVED','Финансирование одобрено','PROCESS','CONTRACT','{}'::jsonb)",UUID.randomUUID(),deal);
        }
        if (status.equals("declined") && "OUTSTANDING_DEBT".equals(body.get("reasonCode"))) db.update("UPDATE deals SET debt_deadline=now()+interval '60 seconds',version=version+1,updated_at=now() WHERE id=? AND stage='PROCESS' AND sub_stage='FINANCE'",deal);
        record("fake-bank",eventId,"credit.decision",external,body);
        return Map.of("processed",true,"duplicate",false);
    }

    /** Проверяет подпись и дедупликацию платёжного события, затем обновляет операцию. */
    @PostMapping("/payments/webhooks") @Transactional
    public Map<String,Boolean> payment(@RequestBody Map<String,Object> body,@RequestHeader(value="X-Fake-Signature",required=false) String signature) {
        verify(body,signature); String eventId=Inputs.required(body,"eventId"), external=Inputs.required(body,"externalPaymentId"), status=Inputs.required(body,"status");
        if (duplicate("fake-payments",eventId)) return Map.of("processed",false,"duplicate",true);
        List<Map<String,Object>> ops=db.queryForList("SELECT * FROM payment_operations WHERE external_payment_id=?",external);
        if (ops.isEmpty()) throw ApiException.notFound("Платёж");
        Map<String,Object> operation=ops.get(0); UUID deal=(UUID)operation.get("deal_id");
        db.update("UPDATE payment_operations SET status=?::\"PaymentStatus\",confirmed_at=CASE WHEN ?='succeeded' THEN now() ELSE NULL END,updated_at=now() WHERE id=?",status,status,operation.get("id"));
        if (status.equals("succeeded")) {
            int changed=db.update("UPDATE deals SET sub_stage='PREPARATION',delivery_step='inspect',version=version+1,updated_at=now() WHERE id=? AND stage='PROCESS' AND sub_stage='PAYMENT'",deal);
            if (changed>0) db.update("INSERT INTO deal_events(id,deal_id,type,label,stage,sub_stage,metadata) VALUES (?,?,'PAYMENT_CONFIRMED','Оплата подтверждена','PROCESS','PREPARATION','{}'::jsonb)",UUID.randomUUID(),deal);
        }
        record("fake-payments",eventId,"payment.decision",external,body);
        return Map.of("processed",true,"duplicate",false);
    }

    /** Создаёт заявку из демонстрационного входящего звонка. */
    @PostMapping("/telephony/calls")
    public ResponseEntity<Map<String,Object>> call(@RequestBody Map<String,Object> body,@RequestAttribute("actor") Actor actor,
        @RequestHeader(value="Idempotency-Key",required=false) String key) {
        actor.requireRole("operator","admin");
        String external=Inputs.required(body,"externalCallId");
        if (duplicate("fake-telephony",external)) {
            String prior=db.queryForObject("SELECT correlation_id FROM external_events WHERE provider='fake-telephony' AND event_id=?",String.class,external);
            return ResponseEntity.status(201).body(queries.get(Inputs.uuid(prior),actor));
        }
        Map<String,Object> request=Map.of("client",Map.of("fullName",Inputs.required(body,"fullName"),"phone",Inputs.required(body,"phone")),"source","Телефон","interestedCarId",Inputs.required(body,"interestedCarId"));
        Map<String,Object> deal=deals.create(request,actor,key);
        record("fake-telephony",external,"call.incoming",deal.get("id").toString(),body);
        return ResponseEntity.status(201).body(deal);
    }

    /** Проверяет, обрабатывалось ли событие провайдера ранее. */
    private boolean duplicate(String provider,String event) { Integer count=db.queryForObject("SELECT count(*) FROM external_events WHERE provider=? AND event_id=?",Integer.class,provider,event); return count!=null&&count>0; }
    /** Сохраняет внешнее событие для дедупликации и диагностики. */
    private void record(String provider,String event,String type,String correlation,Map<String,Object> body) {
        try { db.update("INSERT INTO external_events(id,provider,event_id,event_type,correlation_id,signature_valid,status,payload,processed_at) VALUES (?,?,?,?,?,true,'PROCESSED',?::jsonb,?)",
            UUID.randomUUID(),provider,event,type,correlation,json.writeValueAsString(body),Timestamp.from(Instant.now())); }
        catch(Exception e) { throw new IllegalStateException(e); }
        log.info("integration provider={} eventType={} eventId={} correlationId={}", provider, type, event, correlation);
    }
    /** Сверяет подпись демонстрационного вебхука с секретом приложения. */
    private void verify(Map<String,Object> body,String actual) {
        try { Mac mac=Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
            byte[] digest=mac.doFinal(json.writeValueAsBytes(body)); StringBuilder expected=new StringBuilder(); for(byte b:digest) expected.append(String.format("%02x",b));
            if(actual==null||!MessageDigest.isEqual(expected.toString().getBytes(StandardCharsets.UTF_8),actual.getBytes(StandardCharsets.UTF_8))) throw new ApiException(401,"AUTHENTICATION_REQUIRED","Неверная подпись webhook");
        } catch(ApiException e) { throw e; } catch(Exception e) { throw new IllegalStateException(e); }
    }
}
