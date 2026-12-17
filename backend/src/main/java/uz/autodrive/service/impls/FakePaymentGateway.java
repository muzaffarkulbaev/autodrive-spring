package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.PaymentGateway;

import org.springframework.stereotype.Component;
import uz.autodrive.exception.ApiException;

/** Демонстрационная реализация порта платёжного провайдера. */
@Component
public class FakePaymentGateway implements PaymentGateway {
    /** Преобразует сценарий оплаты в статус платёжной операции. */
    @Override public String paymentStatus(String scenario) {
        return switch(scenario) {
            case "success" -> "succeeded";
            case "declined" -> "declined";
            case "cancelled" -> "cancelled";
            case "pending" -> "pending";
            default -> throw ApiException.validation("Неизвестный сценарий оплаты");
        };
    }
}
