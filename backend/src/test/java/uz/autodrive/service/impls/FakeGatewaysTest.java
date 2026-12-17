package uz.autodrive.service.impls;

import uz.autodrive.service.impls.FakeFinanceGateway;
import uz.autodrive.service.impls.FakeSignatureGateway;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;
import uz.autodrive.exception.ApiException;

/** Проверяет ответы демонстрационных адаптеров внешних провайдеров. */
class FakeGatewaysTest {
    /** Проверяет, что отложенное решение банка остаётся ожидающим фоновой обработки. */
    @Test void delayedDecisionStaysPendingUntilBackgroundApproval() {
        assertEquals("pending",new FakeFinanceGateway().decisionStatus("delayed_approved"));
    }

    /** Проверяет сохранение статуса ошибки банка перед формированием HTTP-ответа. */
    @Test void providerErrorIsPersistableBeforeHttpError() {
        assertEquals("provider_error",new FakeFinanceGateway().decisionStatus("provider_error"));
    }

    /** Проверяет, что отказ электронной подписи блокирует заключение договора. */
    @Test void fakeSignatureDeclineBlocksContract() {
        assertThrows(ApiException.class,()->new FakeSignatureGateway().verify("fake_e_signature","declined"));
    }
}
