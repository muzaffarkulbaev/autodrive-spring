package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.AuthService;

import uz.autodrive.security.Actor;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import uz.autodrive.exception.ApiException;
import uz.autodrive.model.dto.responses.LoginResponse;
import uz.autodrive.model.dto.responses.UserResponse;

/** Управляет паролями и жизненным циклом пользовательских сессий. */
@Service
public class AuthServiceImpl implements AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthServiceImpl.class);
    private final JdbcTemplate db;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    private final SecureRandom random = new SecureRandom();
    private final int ttlHours;

    /** Получает доступ к базе и настраиваемый срок действия сессии. */
    public AuthServiceImpl(JdbcTemplate db, @Value("${autodrive.session-ttl-hours}") int ttlHours) {
        this.db = db;
        this.ttlHours = ttlHours;
    }

    /** Хеширует пароль перед сохранением в базе данных. */
    public String encodePassword(String value) { return passwords.encode(value); }

    /** Проверяет логин и пароль, создаёт сессию с ограниченным сроком жизни и возвращает токен. */
    public LoginResponse login(String login, String password) {
        var users = db.query("SELECT u.id, u.login, u.full_name, u.password_hash, u.active, r.code::text AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.login=?",
            (rs, row) -> Map.<String, Object>of("id", rs.getObject("id", UUID.class), "login", rs.getString("login"),
                "fullName", rs.getString("full_name"), "hash", rs.getString("password_hash"),
                "active", rs.getBoolean("active"), "role", rs.getString("role")), login);
        if (users.isEmpty() || !Boolean.TRUE.equals(users.get(0).get("active")) || !passwords.matches(password, (String) users.get(0).get("hash"))) {
            throw new ApiException(401, "AUTHENTICATION_REQUIRED", "Неверный логин или пароль");
        }
        var user = users.get(0);
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = Instant.now().plus(ttlHours, ChronoUnit.HOURS);
        db.update("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES (?::uuid,?::uuid,?,?)",
            UUID.randomUUID(), user.get("id"), hash(token), java.sql.Timestamp.from(expiresAt));
        log.info("auth action=login actorId={}", user.get("id"));
        return new LoginResponse(token, expiresAt.toString(), userResponse(user));
    }

    /** Находит действующую сессию по хешу токена и создаёт контекст пользователя. */
    public Actor authenticate(String token) {
        try {
            return db.queryForObject("SELECT s.id AS session_id,u.id,u.login,u.full_name,r.code::text AS role FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>now() AND u.active=true",
                (rs, row) -> new Actor(rs.getObject("id", UUID.class), rs.getObject("session_id", UUID.class),
                    rs.getString("login"), rs.getString("full_name"), rs.getString("role")), hash(token));
        } catch (EmptyResultDataAccessException exception) {
            throw new ApiException(401, "AUTHENTICATION_REQUIRED", "Сессия недействительна или истекла");
        }
    }

    /** Отзывает сессию, которой принадлежит пользователь. */
    public void logout(Actor actor) {
        db.update("UPDATE sessions SET revoked_at=now() WHERE id=?::uuid", actor.sessionId());
        log.info("auth action=logout actorId={}", actor.id());
    }

    /** Формирует публичное представление текущего пользователя. */
    public UserResponse currentUser(Actor actor) {
        return new UserResponse(actor.id(), actor.login(), actor.fullName(), actor.role(), true);
    }

    /** Убирает служебные поля записи пользователя из ответа о входе. */
    private UserResponse userResponse(Map<String, Object> row) {
        return new UserResponse((UUID) row.get("id"), (String) row.get("login"), (String) row.get("fullName"),
            (String) row.get("role"), (Boolean) row.get("active"));
    }

    /** Вычисляет SHA-256 токена для хранения и поиска сессии без сохранения токена в открытом виде. */
    private String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception exception) { throw new IllegalStateException(exception); }
    }
}
