package uz.autodrive.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import uz.autodrive.security.Actor;

/** Присваивает запросу идентификатор и записывает завершённое HTTP-действие в журнал. */
@Component
public class RequestIdFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(RequestIdFilter.class);

    /** Фиксирует метод, путь, статус, время и пользователя без тела запроса и секретных заголовков. */
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        String requestId = UUID.randomUUID().toString();
        long startedAt = System.nanoTime();
        request.setAttribute("requestId", requestId);
        response.setHeader("X-Request-Id", requestId);
        MDC.put("requestId", requestId);
        boolean failed = false;
        try {
            chain.doFilter(request, response);
        } catch (ServletException | IOException | RuntimeException | Error exception) {
            failed = true;
            throw exception;
        } finally {
            Actor actor = (Actor) request.getAttribute("actor");
            int status = failed && response.getStatus() < 400 ? 500 : response.getStatus();
            long durationMs = (System.nanoTime() - startedAt) / 1_000_000;
            log.info("http method={} path={} status={} durationMs={} actorId={} role={}",
                request.getMethod(), request.getRequestURI(), status, durationMs,
                actor == null ? "anonymous" : actor.id(), actor == null ? "anonymous" : actor.role());
            MDC.remove("requestId");
        }
    }
}
