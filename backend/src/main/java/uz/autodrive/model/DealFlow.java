package uz.autodrive.model;

import uz.autodrive.exception.ApiException;
import uz.autodrive.model.DealState;

/** Чистые доменные правила допустимых переходов между этапами сделки. */
public final class DealFlow {
    /** Запрещает создание экземпляров класса доменных правил. */
    private DealFlow() {}
    /** Вычисляет новое состояние по текущему этапу, действию и результату внешней операции. */
    public static DealState next(DealState current, String action, String outcome) {
        String stage = current.stage();
        String sub = current.subStage();
        return switch (action) {
            case "schedule-meeting" -> {
                require(stage.equals("NEW") || stage.equals("MEETING"));
                yield new DealState("MEETING", null, null);
            }
            case "book-test-drive" -> {
                require(stage.equals("MEETING"));
                yield new DealState("TEST_DRIVE", null, null);
            }
            case "complete-test-drive" -> {
                require(stage.equals("TEST_DRIVE"));
                yield current;
            }
            case "start-processing" -> {
                require(stage.equals("MEETING") || stage.equals("TEST_DRIVE"));
                yield new DealState("PROCESS", "FINANCE", null);
            }
            case "check-finance", "retry-finance" -> {
                require(stage.equals("PROCESS") && "FINANCE".equals(sub));
                yield "approved".equals(outcome) ? new DealState("PROCESS", "CONTRACT", null) : current;
            }
            case "sign-contract" -> {
                require(stage.equals("PROCESS") && "CONTRACT".equals(sub));
                yield "signed".equals(outcome) ? new DealState("PROCESS", "PAYMENT", null) : current;
            }
            case "confirm-payment" -> {
                require(stage.equals("PROCESS") && "PAYMENT".equals(sub));
                yield "success".equals(outcome) ? new DealState("PROCESS", "PREPARATION", "inspect") : current;
            }
            case "advance-delivery" -> {
                require(stage.equals("PROCESS") && "PREPARATION".equals(sub));
                String next = switch (current.deliveryStep()) {
                    case "inspect" -> "clean";
                    case "clean" -> "accessories";
                    case "accessories" -> "regdocs";
                    case "regdocs" -> "ready";
                    default -> throw ApiException.transition("Подготовка уже завершена");
                };
                yield new DealState("PROCESS", "PREPARATION", next);
            }
            case "schedule-handover" -> {
                require(stage.equals("PROCESS") && "PREPARATION".equals(sub) && "ready".equals(current.deliveryStep()));
                yield new DealState("PROCESS", "HANDOVER", "ready");
            }
            case "complete-handover" -> {
                require(stage.equals("PROCESS") && "HANDOVER".equals(sub));
                yield new DealState("SOLD", null, null);
            }
            case "reject" -> {
                require(!stage.equals("SOLD") && !stage.equals("LOST"));
                yield new DealState("LOST", sub, null);
            }
            default -> throw ApiException.validation("Неизвестное действие");
        };
    }

    /** Отклоняет действие, если его предусловие для текущего этапа не выполнено. */
    private static void require(boolean valid) {
        if (!valid) throw ApiException.transition("Действие недоступно на текущем этапе сделки");
    }
}
