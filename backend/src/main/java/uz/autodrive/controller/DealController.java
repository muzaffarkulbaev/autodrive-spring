package uz.autodrive.controller;

import uz.autodrive.repo.DealQueries;
import uz.autodrive.service.abstractions.DealService;

import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.autodrive.security.Actor;
import uz.autodrive.model.dto.Inputs;
import uz.autodrive.exception.ApiException;
import java.util.List;

/** HTTP-операции со сделками и действиями над их жизненным циклом. */
@RestController
@RequestMapping("/api/v1/deals")
public class DealController {
    private final DealService service;
    private final DealQueries queries;
    /** Получает сервис команд и запросов по сделкам. */
    public DealController(DealService service, DealQueries queries) { this.service=service; this.queries=queries; }

    /** Проверяет параметры фильтрации и возвращает доступную пользователю страницу сделок. */
    @GetMapping
    public Map<String,Object> list(@RequestAttribute("actor") Actor actor,
        @RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="20") int pageSize,
        @RequestParam(required=false) String stage,@RequestParam(required=false) String subStage,
        @RequestParam(required=false) String managerId,@RequestParam(required=false) Boolean archived,
        @RequestParam(required=false) Boolean board,@RequestParam(required=false) String search,
        @RequestParam(required=false) String sort,@RequestParam(required=false) String order) {
        if (stage!=null&&!List.of("NEW","MEETING","TEST_DRIVE","PROCESS","SOLD","LOST").contains(stage)) throw ApiException.validation("Некорректный stage");
        if (subStage!=null&&!List.of("FINANCE","CONTRACT","PAYMENT","PREPARATION","HANDOVER").contains(subStage)) throw ApiException.validation("Некорректный subStage");
        if (sort!=null&&!List.of("createdAt","updatedAt","name","price","stage").contains(sort)) throw ApiException.validation("Некорректный sort");
        if (order!=null&&!List.of("asc","desc").contains(order)) throw ApiException.validation("Некорректный order");
        if (search!=null&&search.length()>100) throw ApiException.validation("Поиск слишком длинный");
        return queries.page(actor,Inputs.positive(page,"page",100000),Inputs.positive(pageSize,"pageSize",100),stage,subStage,managerId,archived,board,search,sort,order);
    }

    /** Создаёт сделку и возвращает её версию в заголовке ETag. */
    @PostMapping
    public ResponseEntity<Map<String,Object>> create(@RequestAttribute("actor") Actor actor,@RequestBody Map<String,Object> body,
        @RequestHeader(value="Idempotency-Key",required=false) String idempotencyKey) {
        Map<String,Object> result=service.create(body,actor,idempotencyKey);
        return ResponseEntity.status(201).eTag("\""+result.get("version")+"\"").body(result);
    }

    /** Возвращает доступную пользователю сделку с текущей версией. */
    @GetMapping("/{dealId}")
    public ResponseEntity<Map<String,Object>> get(@PathVariable String dealId,@RequestAttribute("actor") Actor actor) {
        Map<String,Object> result=queries.get(Inputs.uuid(dealId),actor);
        return ResponseEntity.ok().eTag("\""+result.get("version")+"\"").body(result);
    }

    /** Проверяет доступ к сделке и возвращает историю её событий. */
    @GetMapping("/{dealId}/history")
    public Object history(@PathVariable String dealId,@RequestAttribute("actor") Actor actor) {
        UUID id=Inputs.uuid(dealId); queries.get(id,actor); return queries.history(id);
    }

    /** Применяет действие с проверкой версии If-Match и возвращает результат внешнего сценария. */
    @PostMapping("/{dealId}/actions/{action}")
    public ResponseEntity<Map<String,Object>> act(@PathVariable String dealId,@PathVariable String action,@RequestAttribute("actor") Actor actor,
        @RequestHeader(value="If-Match",required=false) String ifMatch,
        @RequestHeader(value="Idempotency-Key",required=false) String idempotencyKey,
        @RequestBody(required=false) Map<String,Object> body) {
        Map<String,Object> result=service.action(Inputs.uuid(dealId),action,body==null?Map.of():body,Inputs.ifMatch(ifMatch),idempotencyKey,actor);
        String scenario=body==null?null:String.valueOf(body.get("scenario"));
        if (action.equals("check-finance")||action.equals("retry-finance")) {
            Map<String,Object> finance=service.latestFinance(Inputs.uuid(dealId),result);
            String status=String.valueOf(finance.get("status"));
            if ("manual_review".equals(status)||"pending".equals(status)) return ResponseEntity.status(202).body(finance);
            if ("provider_error".equals(status))
                throw new ApiException(503,"BANK_PROVIDER_UNAVAILABLE","Банк недоступен",Map.of("applicationId",finance.get("applicationId")));
            if ("expired".equals(status))
                throw new ApiException(409,"DEAL_TRANSITION_NOT_ALLOWED","Срок решения банка истёк",Map.of("applicationId",finance.get("applicationId")));
        }
        if (action.equals("confirm-payment") && "pending".equals(scenario))
            return ResponseEntity.status(202).body(service.latestPayment(Inputs.uuid(dealId)));
        if (action.equals("confirm-payment") && ("declined".equals(scenario)||"cancelled".equals(scenario)))
            throw new ApiException(409,"CONFLICT","Fake-платёж: "+scenario,Map.of("operationId",service.latestPayment(Inputs.uuid(dealId)).get("id")));
        return ResponseEntity.ok().eTag("\""+result.get("version")+"\"").body(result);
    }
}
