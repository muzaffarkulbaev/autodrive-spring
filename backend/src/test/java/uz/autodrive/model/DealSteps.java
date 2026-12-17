package uz.autodrive.model;

import uz.autodrive.model.DealFlow;
import uz.autodrive.model.DealState;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import io.cucumber.java.ru.Допустим;
import io.cucumber.java.ru.Когда;
import io.cucumber.java.ru.Тогда;

/** Связывает шаги BDD-сценариев с чистыми правилами переходов сделки. */
public class DealSteps {
    private DealState state;
    private RuntimeException error;

    /** Создаёт исходное состояние сделки для сценария. */
    @Допустим("сделка находится на этапе {string} и подэтапе {string}")
    public void state(String stage,String sub) { state=new DealState(stage,"нет".equals(sub)?null:sub,null); }

    /** Применяет действие и запоминает возможную доменную ошибку. */
    @Когда("менеджер выполняет {string} с результатом {string}")
    public void action(String name,String outcome) {
        try { state=DealFlow.next(state,name,outcome); }
        catch(RuntimeException exception) { error=exception; }
    }

    /** Сверяет фактический этап и подэтап с ожидаемыми. */
    @Тогда("итоговый этап {string} и подэтап {string}")
    public void result(String stage,String sub) { assertEquals(stage,state.stage()); assertEquals(sub,state.subStage()); }

    /** Проверяет, что недопустимый переход завершился ошибкой. */
    @Тогда("переход отклонён")
    public void rejected() { assertNotNull(error); }
}
