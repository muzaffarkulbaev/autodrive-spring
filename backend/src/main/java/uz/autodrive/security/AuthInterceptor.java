package uz.autodrive.security;

import uz.autodrive.service.abstractions.AuthService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import uz.autodrive.exception.ApiException;

/** Проверяет Bearer-токен перед обращением к защищённым API. */
@Component
public class AuthInterceptor implements HandlerInterceptor {
    private final AuthService auth;

    /** Получает сервис для проверки токенов защищённых запросов. */
    public AuthInterceptor(AuthService auth) { this.auth = auth; }

    /** Пропускает preflight-запросы и помещает аутентифицированного пользователя в атрибут запроса. */
    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equals(request.getMethod())) return true;
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ") || header.length() <= 7) {
            throw new ApiException(401, "AUTHENTICATION_REQUIRED", "Требуется вход в систему");
        }
        request.setAttribute("actor", auth.authenticate(header.substring(7)));
        return true;
    }
}
