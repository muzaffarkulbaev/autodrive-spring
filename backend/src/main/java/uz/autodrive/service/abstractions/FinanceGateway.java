package uz.autodrive.service.abstractions;

/** Порт внешнего провайдера кредитных решений. */
public interface FinanceGateway {
    /** Возвращает статус кредитной заявки для заданного сценария провайдера. */
    String decisionStatus(String scenario);
}
