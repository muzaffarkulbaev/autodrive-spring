package uz.autodrive;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Точка входа Spring Boot и включения фоновых задач. */
@SpringBootApplication
@EnableScheduling
public class AutoDriveApplication {
    /** Запускает приложение с переданными аргументами командной строки. */
    public static void main(String[] args) {
        SpringApplication.run(AutoDriveApplication.class, args);
    }
}
