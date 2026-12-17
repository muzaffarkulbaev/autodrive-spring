package uz.autodrive.config;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import uz.autodrive.service.abstractions.AuthService;

/** Идемпотентно наполняет демонстрационную базу пользователями, каталогом и сделками. */
@Component
public class DemoSeeder implements ApplicationRunner {
    /** Демонстрационный пользователь с предсказуемыми учётными данными. */
    private record Person(int number, String role, String name, String login, String password) {}
    /** Спецификация модели для наполнения каталога. */
    private record CarSpec(String model, String[] trims, long[] prices, String[] colors) {}
    /** Количество демонстрационных сделок в указанном состоянии. */
    private record Plan(String stage, String subStage, int count) {}

    private static final List<Person> PEOPLE = List.of(
        new Person(101,"manager","Азиз Рахимов","m.1","mgr2026"),
        new Person(102,"manager","Дилшод Кариев","m.2","mgr2026"),
        new Person(103,"manager","Санжар Юсупов","m.3","mgr2026"),
        new Person(104,"manager","Малика Ниязова","m.4","mgr2026"),
        new Person(105,"manager","Тимур Алиев","m.5","mgr2026"),
        new Person(111,"operator","Нодира Юсупова","op.1","op2026"),
        new Person(112,"operator","Гулнора Хакимова","op.2","op2026"),
        new Person(113,"operator","Бекзод Салимов","op.3","op2026"),
        new Person(121,"head","Рустам Абдуллаев","head","head2026"),
        new Person(122,"admin","Администратор","admin","admin2026")
    );
    private static final List<CarSpec> CARS = List.of(
        new CarSpec("Chazor",new String[]{"55KM Luxe","120KM Comfort","120KM Flagship","55KM Active"},new long[]{284043100,289310000,315200000,279000000},new String[]{"White","Серый","Чёрный"}),
        new CarSpec("Song Plus",new String[]{"Comfort","Design","Flagship"},new long[]{298000000,315000000,340000000},new String[]{"White","Серый","Синий","Красный"}),
        new CarSpec("Song Pro",new String[]{"Comfort","Design","Flagship"},new long[]{280000000,298000000,320000000},new String[]{"White","Серый","Чёрный"}),
        new CarSpec("Han",new String[]{"EV Comfort","EV Premium","EV Flagship"},new long[]{410000000,445000000,490000000},new String[]{"Чёрный","Серый","Красный","Синий"}),
        new CarSpec("Tang",new String[]{"DM-i 7 мест","EV Flagship"},new long[]{560000000,620000000},new String[]{"White","Чёрный","Серый"}),
        new CarSpec("Seal 6",new String[]{"Dynamic","Design","AWD Performance"},new long[]{365000000,398000000,440000000},new String[]{"White","Серый","Синий","Чёрный"}),
        new CarSpec("Dolphin",new String[]{"Active","Comfort","Design"},new long[]{265000000,288000000,305000000},new String[]{"White","Синий","Серый","Красный"}),
        new CarSpec("E2",new String[]{"Comfort","Design"},new long[]{220000000,242000000},new String[]{"White","Серый","Красный"}),
        new CarSpec("Seagull",new String[]{"Active","Comfort","Design"},new long[]{160000000,178000000,195000000},new String[]{"White","Серый","Синий","Зелёный"}),
        new CarSpec("Yuan Plus",new String[]{"Comfort","Design"},new long[]{295000000,318000000},new String[]{"White","Серый","Зелёный","Чёрный"}),
        new CarSpec("Yuan Up",new String[]{"Comfort","Design"},new long[]{270000000,290000000},new String[]{"White","Серый","Синий","Зелёный"})
    );
    private static final List<Plan> PLAN = List.of(
        new Plan("NEW",null,4),new Plan("MEETING",null,3),new Plan("TEST_DRIVE",null,2),new Plan("PROCESS","FINANCE",2),
        new Plan("PROCESS","CONTRACT",1),new Plan("PROCESS","PAYMENT",1),new Plan("PROCESS","PREPARATION",1),new Plan("PROCESS","HANDOVER",1),
        new Plan("SOLD",null,3),new Plan("LOST","FINANCE",2),new Plan("NEW",null,14),new Plan("MEETING",null,11),
        new Plan("TEST_DRIVE",null,8),new Plan("PROCESS","FINANCE",12),new Plan("PROCESS","CONTRACT",7),new Plan("PROCESS","PAYMENT",6),
        new Plan("PROCESS","PREPARATION",7),new Plan("PROCESS","HANDOVER",4),new Plan("SOLD",null,7),new Plan("LOST","FINANCE",4)
    );
    private static final String[] NAMES = {"Акмал Саидов","Мадина Каримова","Жасур Алиев","Нигина Юсупова","Сардор Рахимов","Дилноза Усманова","Бехруз Абдуллаев","Шахноза Каримова","Азизбек Тошматов","Зарина Нурматова","Улугбек Хамидов","Малика Ахмедова","Темур Мирзаев","Севара Усманова","Бобур Алиев","Нафиса Юлдашева","Камрон Холматов","Мохира Рахмонова","Шерзод Ибрагимов","Лола Эргашева"};
    private static final String[] SOURCES = {"Instagram","Telegram","Сайт","Телефон","Колл-центр"};
    private static final Map<String,String> HEX = Map.of("White","#FFFFFF","Серый","#777777","Чёрный","#111111","Синий","#2457A6","Красный","#A62C2C","Зелёный","#47735B");

    private final JdbcTemplate db;
    private final AuthService auth;
    private final boolean enabled;

    /** Получает базу, сервис хеширования паролей и флаг наполнения. */
    public DemoSeeder(JdbcTemplate db, AuthService auth, @Value("${autodrive.seed}") boolean enabled) {
        this.db=db; this.auth=auth; this.enabled=enabled;
    }

    /** Создаёт предсказуемый UUID для демонстрационных записей. */
    public static UUID id(int number) { return UUID.fromString("00000000-0000-4000-8000-"+String.format("%012d",number)); }

    /** Запускает наполнение при включённой настройке autodrive.seed в одной транзакции. */
    @Override @Transactional
    public void run(ApplicationArguments args) {
        if (!enabled) return;
        seedRolesAndUsers();
        seedCatalog();
        seedDeals();
    }

    /** Добавляет роли и тестовых пользователей, не дублируя существующие записи. */
    private void seedRolesAndUsers() {
        String[] roles={"operator","manager","head","admin"};
        String[] names={"Оператор","Менеджер","Руководитель","Администратор"};
        for (int i=0;i<roles.length;i++) {
            db.update("INSERT INTO roles(id,code,name,updated_at) VALUES (?::uuid,?::\"RoleCode\",?,now()) ON CONFLICT(code) DO NOTHING",id(i+1),roles[i],names[i]);
        }
        for (Person person: PEOPLE) {
            int roleNumber = switch (person.role) { case "operator" -> 1; case "manager" -> 2; case "head" -> 3; default -> 4; };
            db.update("INSERT INTO users(id,role_id,login,password_hash,full_name,updated_at) VALUES (?::uuid,?::uuid,?,?,?,now()) ON CONFLICT(login) DO NOTHING",
                id(person.number),id(roleNumber),person.login,auth.encodePassword(person.password),person.name);
        }
    }

    /** Добавляет цвета, модели, комплектации и складские автомобили. */
    private void seedCatalog() {
        List<String> allColors = new ArrayList<>();
        for (CarSpec car: CARS) for (String color:car.colors) if (!allColors.contains(color)) allColors.add(color);
        for (int i=0;i<allColors.size();i++) {
            String name=allColors.get(i);
            db.update("INSERT INTO colors(id,name,hex) VALUES (?::uuid,?,?) ON CONFLICT(name) DO NOTHING",id(300+i),name,HEX.get(name));
        }
        int trimNumber=500, inventoryNumber=1000;
        for (int i=0;i<CARS.size();i++) {
            CarSpec car=CARS.get(i);
            UUID carId=id(400+i);
            db.update("INSERT INTO cars(id,model,photo_key,specs,updated_at) VALUES (?::uuid,? ,?,'{}'::jsonb,now()) ON CONFLICT(model) DO NOTHING",carId,car.model,car.model);
            for (String color:car.colors) {
                db.update("INSERT INTO car_colors(car_id,color_id) VALUES (?::uuid,?::uuid) ON CONFLICT DO NOTHING",carId,id(300+allColors.indexOf(color)));
            }
            for (int j=0;j<car.trims.length;j++) {
                UUID trimId=id(trimNumber++);
                db.update("INSERT INTO trims(id,car_id,name,price,specs,updated_at) VALUES (?::uuid,?::uuid,?,?, '{}'::jsonb,now()) ON CONFLICT(car_id,name) DO NOTHING",trimId,carId,car.trims[j],car.prices[j]);
                String vin="LC0C"+String.format("%013d",inventoryNumber);
                db.update("INSERT INTO inventory_vehicles(id,vin,trim_id,color_id,updated_at) VALUES (?::uuid,?,?::uuid,?::uuid,now()) ON CONFLICT(vin) DO NOTHING",id(inventoryNumber++),vin,trimId,id(300+allColors.indexOf(car.colors[0])));
            }
        }
    }

    /** Создаёт демонстрационные сделки, события, оценки и записи на встречи. */
    private void seedDeals() {
        int row=0, dealNumber=2000;
        Instant now=Instant.now();
        for (Plan plan:PLAN) for (int offset=0;offset<plan.count;offset++) {
            UUID dealId=id(dealNumber++);
            int index=row++;
            Integer exists=db.queryForObject("SELECT count(*) FROM deals WHERE id=?::uuid",Integer.class,dealId);
            if (exists!=null && exists>0) continue;
            UUID managerId=id(101+index%5);
            UUID creatorId=index%3==0?id(111+index%3):managerId;
            UUID carId=id(400+index%CARS.size());
            UUID clientId=id(3000+index);
            String phone="+998 90 "+String.format("%03d",100+index)+"-00-"+String.format("%02d",index);
            String normalized=phone.replaceAll("\\D","");
            Instant createdAt=now.minusSeconds((long)(index+2)*86400);
            boolean closed=plan.stage.equals("SOLD")||plan.stage.equals("LOST");
            Instant closedAt=closed?now.minusSeconds((long)offset*86400):null;
            db.update("INSERT INTO clients(id,full_name,phone,normalized_phone,created_at,updated_at) VALUES (?::uuid,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
                clientId,NAMES[index%NAMES.length]+" "+(index+1),phone,normalized,Timestamp.from(createdAt),Timestamp.from(createdAt));
            boolean early=plan.stage.equals("NEW")||plan.stage.equals("MEETING")||plan.stage.equals("TEST_DRIVE");
            CarSpec car=CARS.get(index%CARS.size());
            UUID trimId=early?null:firstTrimId(index%CARS.size());
            UUID colorId=early?null:firstColorId(car.colors[0]);
            BigDecimal price=early?null:BigDecimal.valueOf(car.prices[0]);
            db.update("INSERT INTO deals(id,client_id,manager_id,created_by_id,interested_car_id,trim_id,color_id,stage,sub_stage,source,price,payment_type,delivery_step,closed_at,sold_at,archived_at,lost_reason,created_at,updated_at) VALUES (?::uuid,?::uuid,?::uuid,?::uuid,?::uuid,?::uuid,?::uuid,?::\"DealStage\",?::\"DealSubStage\",?,?,?,?,?,?,?,?,?,?)",
                dealId,clientId,managerId,creatorId,carId,trimId,colorId,plan.stage,plan.subStage,SOURCES[index%SOURCES.length],price,
                plan.stage.equals("SOLD")?"cash":null,plan.subStage==null?null:plan.subStage.equals("PREPARATION")?"clean":plan.subStage.equals("HANDOVER")?"ready":null,
                closedAt==null?null:Timestamp.from(closedAt),plan.stage.equals("SOLD")?Timestamp.from(closedAt):null,
                closedAt==null?null:Timestamp.from(closedAt),plan.stage.equals("LOST")?"Передумал покупать":null,
                Timestamp.from(createdAt),Timestamp.from(createdAt));
            db.update("INSERT INTO deal_events(id,deal_id,type,label,stage,sub_stage,metadata,occurred_at) VALUES (?::uuid,?::uuid,'DEMO_SEEDED','Демо-сделка создана',?::\"DealStage\",?::\"DealSubStage\",'{}'::jsonb,?)",
                UUID.randomUUID(),dealId,plan.stage,plan.subStage,Timestamp.from(createdAt));
            if (plan.stage.equals("SOLD") && offset!=2) {
                db.update("INSERT INTO ratings(id,deal_id,deal_score,manager_score,process_score,comment) VALUES (?::uuid,?::uuid,?,?,?,'Демо-отзыв клиента')",
                    UUID.randomUUID(),dealId,4+offset%2,5,4);
            }
            if (plan.stage.equals("MEETING")||plan.stage.equals("TEST_DRIVE")||"HANDOVER".equals(plan.subStage)) {
                String kind=plan.stage.equals("MEETING")?"MEETING":plan.stage.equals("TEST_DRIVE")?"TEST_DRIVE":"HANDOVER";
                Instant starts=now.plusSeconds((long)(index+1)*7200);
                db.update("INSERT INTO appointments(id,deal_id,manager_id,kind,starts_at,ends_at,updated_at) VALUES (?::uuid,?::uuid,?::uuid,?::\"AppointmentKind\",?,?,now())",
                    UUID.randomUUID(),dealId,managerId,kind,Timestamp.from(starts),Timestamp.from(starts.plusSeconds(3600)));
            }
        }
    }

    /** Находит идентификатор первой комплектации выбранной модели. */
    private UUID firstTrimId(int carIndex) {
        int number=500;
        for (int i=0;i<carIndex;i++) number+=CARS.get(i).trims.length;
        return id(number);
    }
    /** Находит демонстрационный идентификатор цвета по его названию. */
    private UUID firstColorId(String color) {
        List<String> colors=new ArrayList<>();
        for (CarSpec car:CARS) for (String entry:car.colors) if (!colors.contains(entry)) colors.add(entry);
        return id(300+colors.indexOf(color));
    }
}
