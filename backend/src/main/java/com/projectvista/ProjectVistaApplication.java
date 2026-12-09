package com.projectvista;

import java.util.Arrays;
import org.flywaydb.core.Flyway;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;

@SpringBootApplication
public class ProjectVistaApplication {
    @Bean
    ApplicationRunner fillLegacyPhones(AccountMapper accounts) {
        return args -> { if(!args.containsOption("projectvista.migrate-only")) accounts.backfillPhones(); };
    }

    public static void main(String[] args) {
        if (Arrays.asList(args).contains("--projectvista.migrate-only")) {
            String[] settings = Arrays.copyOf(args, args.length + 1);
            settings[args.length] = "--spring.flyway.enabled=true";
            try (var context = new SpringApplicationBuilder(ProjectVistaApplication.class)
                    .web(WebApplicationType.NONE).run(settings)) {
                context.getBean(Flyway.class).validate();
            }
            return;
        }
        SpringApplication.run(ProjectVistaApplication.class, args);
    }
}
