package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.FinanceGateway;

import org.springframework.stereotype.Component;
import uz.autodrive.exception.ApiException;

/** Демонстрационная реализация порта кредитного провайдера. */
@Component
public class FakeFinanceGateway implements FinanceGateway {
    /** Преобразует выбранный сценарий банка в статус кредитной заявки. */
    @Override public String decisionStatus(String scenario) {
        return switch(scenario) {
            case "approved" -> "approved";
            case "declined", "debt" -> "declined";
            case "manual_review" -> "manual_review";
            case "expired" -> "expired";
            case "delayed_approved" -> "pending";
            case "provider_error", "timeout" -> "provider_error";
            default -> throw ApiException.validation("Неизвестный сценарий финансирования");
        };
    }
}
