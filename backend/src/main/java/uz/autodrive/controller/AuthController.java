package uz.autodrive.controller;

import uz.autodrive.security.Actor;
import uz.autodrive.service.abstractions.AuthService;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import uz.autodrive.model.dto.Inputs;
import uz.autodrive.model.dto.requests.LoginRequest;
import uz.autodrive.model.dto.responses.LoginResponse;
import uz.autodrive.model.dto.responses.UserResponse;

/** HTTP-эндпоинты входа, выхода и получения текущего пользователя. */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final AuthService auth;
    /** Получает сервис аутентификации для HTTP-операций с сессией. */
    public AuthController(AuthService auth) { this.auth = auth; }

    /** Проверяет учётные данные и выдаёт токен новой сессии. */
    @PostMapping("/login")
    public LoginResponse login(@RequestBody LoginRequest body) {
        return auth.login(Inputs.required(body.login(), "login"), Inputs.required(body.password(), "password"));
    }

    /** Отзывает текущую сессию пользователя. */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestAttribute("actor") Actor actor) {
        auth.logout(actor);
        return ResponseEntity.noContent().build();
    }

    /** Возвращает данные пользователя из проверенной сессии. */
    @GetMapping("/me")
    public UserResponse me(@RequestAttribute("actor") Actor actor) { return auth.currentUser(actor); }
}
