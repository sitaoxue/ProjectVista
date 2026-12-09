package com.projectvista;

import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
interface MaterialMapper {
    String SELECT = """
        SELECT m.id,m.name,m.type,u.name AS uploadedBy,DATE_FORMAT(m.uploaded_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS uploadedAt,m.text
        FROM pv_material m JOIN pv_user u ON u.id=m.uploader_id WHERE m.project_id=#{projectId}
        """;

    record Material(String id,String name,String type,String uploadedBy,String uploadedAt,String text) {
        public String getStatus(){return "DOCX".equals(type)?"ready":"parsed";}
        public boolean isFile(){return "DOCX".equals(type);}
        public List<Object> getExtracts(){return List.of();}
    }

    @Select(SELECT+" ORDER BY m.uploaded_at DESC,m.id")
    List<Material> list(String projectId);

    @Select(SELECT+" AND m.id=#{id}")
    Material get(String projectId,String id);

    @Insert("INSERT INTO pv_material(id,project_id,uploader_id,name,type,text) VALUES(#{id},#{projectId},#{uploaderId},#{name},#{type},#{text})")
    void insert(String id,String projectId,String uploaderId,String name,String type,String text);
}
