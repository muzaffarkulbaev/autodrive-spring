package uz.autodrive.model;

import uz.autodrive.model.DealFlow;
import uz.autodrive.model.DealState;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;
import uz.autodrive.exception.ApiException;

/** Проверяет доменные переходы сделки независимо от HTTP и базы данных. */
class DealFlowTest {
    /** Проверяет полный успешный путь от новой заявки до продажи. */
    @Test void happyPathReachesSold() {
        var state=new DealState("NEW",null,null);
        state=DealFlow.next(state,"schedule-meeting",null);
        state=DealFlow.next(state,"book-test-drive",null);
        state=DealFlow.next(state,"start-processing",null);
        state=DealFlow.next(state,"check-finance","approved");
        state=DealFlow.next(state,"sign-contract","signed");
        state=DealFlow.next(state,"confirm-payment","success");
        for(int i=0;i<4;i++) state=DealFlow.next(state,"advance-delivery",null);
        state=DealFlow.next(state,"schedule-handover",null);
        state=DealFlow.next(state,"complete-handover",null);
        assertEquals("SOLD",state.stage());
    }

    /** Проверяет запрет пропуска финансирования и повторной продажи. */
    @Test void cannotSkipFinanceOrSellTwice() {
        assertThrows(ApiException.class,()->DealFlow.next(new DealState("NEW",null,null),"sign-contract","signed"));
        assertThrows(ApiException.class,()->DealFlow.next(new DealState("SOLD",null,null),"complete-handover",null));
    }

    /** Проверяет сохранение этапа при незавершённом платеже. */
    @Test void pendingPaymentKeepsStage() {
        var before=new DealState("PROCESS","PAYMENT",null);
        assertEquals(before,DealFlow.next(before,"confirm-payment","pending"));
    }
}
