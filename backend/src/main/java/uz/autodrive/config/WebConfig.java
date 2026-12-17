package uz.autodrive.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import uz.autodrive.security.AuthInterceptor;

/** Настраивает аутентификацию запросов и разрешённые CORS-источники. */
@Configuration
public class WebConfig implements WebMvcConfigurer {
    private final AuthInterceptor auth;
    private final String corsOrigins;

    /** Получает перехватчик аутентификации и список разрешённых CORS-источников. */
    public WebConfig(AuthInterceptor auth, @Value("${autodrive.cors-origin}") String corsOrigins) {
        this.auth = auth;
        this.corsOrigins = corsOrigins;
    }

    /** Защищает API токеном, исключая вход, проверки состояния и подписанные вебхуки. */
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(auth).addPathPatterns("/api/v1/**")
            .excludePathPatterns("/api/v1/health", "/api/v1/readiness", "/api/v1/auth/login",
                "/api/v1/dev/integrations/banking/webhooks", "/api/v1/dev/integrations/payments/webhooks");
    }

    /** Разрешает настроенные источники, методы и заголовки для API. */
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/v1/**").allowedOrigins(corsOrigins.split(","))
            .allowedMethods("GET", "POST", "OPTIONS").allowedHeaders("Authorization", "Content-Type", "If-Match", "Idempotency-Key")
            .exposedHeaders("ETag", "X-Request-Id");
    }
}
