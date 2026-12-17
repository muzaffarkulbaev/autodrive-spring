package uz.autodrive;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Map;
import java.util.List;
import java.util.Set;
import java.lang.reflect.Method;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import uz.autodrive.controller.AuthController;
import uz.autodrive.controller.CatalogController;
import uz.autodrive.controller.ClientController;
import uz.autodrive.controller.DealController;
import uz.autodrive.controller.DevController;
import uz.autodrive.controller.ReportingController;
import uz.autodrive.controller.SystemController;

/** Проверяет согласованность OpenAPI-контракта с маршрутами Spring-контроллеров. */
class ContractTest {
    /** Проверяет уникальность операций, наличие ответов и реализацию объявленных маршрутов. */
    @Test @SuppressWarnings("unchecked") void openApiHasUniqueDocumentedOperations() throws Exception {
        Path path=Path.of("openapi/autodrive.openapi.yaml");
        assertTrue(Files.exists(path));
        Map<String,Object> api=new ObjectMapper(new YAMLFactory()).readValue(path.toFile(),Map.class);
        assertEquals("3.1.0",api.get("openapi"));
        Map<String,Object> paths=(Map<String,Object>)api.get("paths");
        Set<String> operations=new HashSet<>(); int count=0;
        for(Object raw:paths.values()) {
            Map<String,Object> methods=(Map<String,Object>)raw;
            for(String method:Set.of("get","post","put","patch","delete")) if(methods.containsKey(method)) {
                Map<String,Object> operation=(Map<String,Object>)methods.get(method);
                String id=(String)operation.get("operationId");
                assertNotNull(id); assertTrue(operations.add(id),"Duplicate operation: "+id);
                assertNotNull(operation.get("responses")); count++;
            }
        }
        assertEquals(35,count);
        assertTrue(operations.containsAll(Set.of("login","listCars","createDeal","checkFinance","confirmPayment","completeHandover","getAnalytics")));
        Set<String> routes=new HashSet<>();
        for(Class<?> controller:List.of(SystemController.class,AuthController.class,CatalogController.class,ClientController.class,
            DealController.class,DevController.class,ReportingController.class)) {
            String base=controller.getAnnotation(RequestMapping.class).value()[0];
            for(Method method:controller.getDeclaredMethods()) {
                GetMapping get=method.getAnnotation(GetMapping.class);
                PostMapping post=method.getAnnotation(PostMapping.class);
                if(get!=null) routes.add("get "+base+(get.value().length==0?"":get.value()[0]));
                if(post!=null) routes.add("post "+base+(post.value().length==0?"":post.value()[0]));
            }
        }
        for(var entry:paths.entrySet()) {
            Map<String,Object> methods=(Map<String,Object>)entry.getValue();
            for(String verb:Set.of("get","post")) if(methods.containsKey(verb)) {
                String route=verb+" /api/v1"+entry.getKey();
                boolean genericAction=route.startsWith("post /api/v1/deals/{dealId}/actions/")
                    && routes.contains("post /api/v1/deals/{dealId}/actions/{action}");
                assertTrue(routes.contains(route)||genericAction,"Missing Spring route: "+route);
            }
        }
    }
}
