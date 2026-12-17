package uz.autodrive.service.abstractions;

/** Порт проверки подписания договора. */
public interface SignatureGateway {
    /** Проверяет способ подписания и итоговый сценарий; при недопустимом результате выбрасывает ошибку. */
    void verify(String method, String scenario);
}
