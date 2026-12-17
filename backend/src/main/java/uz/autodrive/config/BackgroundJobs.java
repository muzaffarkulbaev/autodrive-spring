package uz.autodrive.config;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Обрабатывает отложенные демонстрационные события и истечение срока задолженности. */
@Component
public class BackgroundJobs {
    private static final Logger log = LoggerFactory.getLogger(BackgroundJobs.class);
    private final JdbcTemplate db;
    /** Получает доступ к базе для обработки фоновых событий. */
    public BackgroundJobs(JdbcTemplate db) { this.db=db; }

    /** Помечает уведомления отправленными, завершает отложенные решения банка и закрывает просроченные сделки. */
    @Scheduled(fixedDelay=5000) @Transactional
    public void run() {
        int notifications=db.update("UPDATE notification_outbox SET status='sent_simulated',processed_at=now(),attempts=attempts+1 WHERE status='queued' AND available_at<=now()");
        if (notifications>0) log.info("background action=NOTIFICATIONS_SENT count={}",notifications);
        List<Map<String,Object>> delayed=db.queryForList("SELECT id,deal_id FROM credit_applications WHERE status='pending' AND scenario='delayed_approved' AND created_at<=now()-interval '5 seconds' ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED");
        for (Map<String,Object> application:delayed) {
            UUID dealId=(UUID)application.get("deal_id");
            db.update("UPDATE credit_applications SET status='approved',updated_at=now() WHERE id=?",application.get("id"));
            int changed=db.update("UPDATE deals SET sub_stage='CONTRACT',debt_deadline=NULL,version=version+1,updated_at=now() WHERE id=? AND stage='PROCESS' AND sub_stage='FINANCE'",dealId);
            if (changed>0) db.update("INSERT INTO deal_events(id,deal_id,type,label,stage,sub_stage,metadata) VALUES (?,?,'FINANCE_APPROVED','Финансирование одобрено','PROCESS','CONTRACT','{}'::jsonb)",UUID.randomUUID(),dealId);
            log.info("background action=FINANCE_APPROVED dealId={} applicationId={}",dealId,application.get("id"));
        }
        List<Map<String,Object>> due=db.queryForList("SELECT id,sub_stage,inventory_vehicle_id FROM deals WHERE closed_at IS NULL AND debt_deadline<=now() ORDER BY debt_deadline LIMIT 100 FOR UPDATE SKIP LOCKED");
        for (Map<String,Object> row:due) {
            UUID id=(UUID)row.get("id"); Instant now=Instant.now();
            db.update("UPDATE deals SET stage='LOST',closed_at=?,archived_at=?,debt_deadline=NULL,lost_reason='Отказ банка, задолженность не погашена',inventory_vehicle_id=NULL,version=version+1,updated_at=? WHERE id=?",Timestamp.from(now),Timestamp.from(now),Timestamp.from(now),id);
            db.update("UPDATE appointments SET status='CANCELLED',updated_at=now() WHERE deal_id=? AND status='SCHEDULED'",id);
            if (row.get("inventory_vehicle_id")!=null) db.update("UPDATE inventory_vehicles SET status='AVAILABLE',updated_at=now() WHERE id=?",row.get("inventory_vehicle_id"));
            db.update("INSERT INTO deal_events(id,deal_id,type,label,stage,sub_stage,metadata) VALUES (?,?,'DEBT_DEADLINE_EXPIRED','Отказ банка, задолженность не погашена','LOST',?::\"DealSubStage\",'{}'::jsonb)",UUID.randomUUID(),id,row.get("sub_stage"));
            db.update("INSERT INTO audit_logs(id,action,entity_type,entity_id,metadata) VALUES (?,'DEBT_DEADLINE_EXPIRED','deal',?,'{}'::jsonb)",UUID.randomUUID(),id.toString());
            log.info("background action=DEBT_DEADLINE_EXPIRED dealId={}",id);
        }
    }
}
