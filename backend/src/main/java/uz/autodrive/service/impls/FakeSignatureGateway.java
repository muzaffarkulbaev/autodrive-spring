package uz.autodrive.service.impls;

import uz.autodrive.service.abstractions.SignatureGateway;

import org.springframework.stereotype.Component;
import uz.autodrive.exception.ApiException;

/** Демонстрационная проверка способа и результата подписания договора. */
@Component
public class FakeSignatureGateway implements SignatureGateway {
    /** Проверяет допустимость сценария подписи и отклоняет неуспешную электронную подпись. */
    @Override public void verify(String method,String scenario) {
        if (!method.equals("salon")&&!method.equals("fake_e_signature")) throw ApiException.validation("Некорректный способ подписания");
        if (!java.util.List.of("signed","declined","expired").contains(scenario)) throw ApiException.validation("Некорректный сценарий подписи");
        if (method.equals("fake_e_signature")&&!scenario.equals("signed")) throw new ApiException(409,"CONFLICT","Fake-подпись: "+scenario);
    }
}
