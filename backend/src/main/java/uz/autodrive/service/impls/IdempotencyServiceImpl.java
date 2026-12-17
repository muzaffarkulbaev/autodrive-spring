package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.IdempotencyService;

import uz.autodrive.exception.ApiException;
import uz.autodrive.model.dto.Inputs;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Сохраняет и воспроизводит ответы на повторные команды с ключом идемпотентности. */
@Service
public class IdempotencyServiceImpl implements IdempotencyService {
    private final JdbcTemplate db; private final ObjectMapper json;
    /** Получает базу и JSON-сериализатор для хранения ответов команд. */
    public IdempotencyServiceImpl(JdbcTemplate db,ObjectMapper json) { this.db=db; this.json=json; }

    /** Возвращает ранее сохранённый ответ либо отклоняет повторное использование ключа с другим телом. */
    @SuppressWarnings("unchecked")
    public Map<String,Object> replay(UUID actor,String operation,String key,Map<String,Object> body) {
        Inputs.idempotencyKey(key);
        List<Map<String,Object>> rows=db.queryForList("SELECT request_hash,response FROM idempotency_records WHERE actor_id=? AND operation=? AND key=? AND expires_at>now()",actor,operation,key);
        if (rows.isEmpty()) return null;
        if (!hash(body).equals(rows.get(0).get("request_hash"))) throw new ApiException(409,"CONFLICT","Ключ повторён с другим запросом");
        try { return json.readValue(rows.get(0).get("response").toString(),Map.class); }
        catch(Exception e) { throw new IllegalStateException(e); }
    }

    /** Сохраняет хеш запроса и ответ на 24 часа для безопасного повтора команды. */
    public void save(UUID actor,String operation,String key,Map<String,Object> body,int status,Map<String,Object> result) {
        try { db.update("INSERT INTO idempotency_records(id,actor_id,operation,key,request_hash,status_code,response,expires_at) VALUES (?,?,?,?,?,?,?::jsonb,?)",
            UUID.randomUUID(),actor,operation,key,hash(body),status,json.writeValueAsString(result),java.sql.Timestamp.from(Instant.now().plusSeconds(86400)));
        } catch(Exception e) { throw new IllegalStateException(e); }
    }

    /** Вычисляет SHA-256 сериализованного тела запроса. */
    private String hash(Map<String,Object> value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(value).getBytes(StandardCharsets.UTF_8))); }
        catch(Exception e) { throw new IllegalStateException(e); }
    }
}
