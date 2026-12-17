package uz.autodrive.service.abstractions;

/** Порт внешнего платёжного провайдера. */
public interface PaymentGateway {
    /** Возвращает статус платёжной операции для заданного сценария провайдера. */
    String paymentStatus(String scenario);
}
